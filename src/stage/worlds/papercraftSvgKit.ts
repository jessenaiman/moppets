/**
 * Reusable Crisp SVG Cardboard Texture Kit for Studio 404 (`xikhar/papercraft`).
 *
 * Cuts every repeatable Studio 404 architectural & prop surface down to clean,
 * resolution-independent SVG vector artwork rasterized once at 512px into a cached
 * `THREE.CanvasTexture` — razor-sharp hand-inked borders, lit-side paper lips,
 * and zero runtime Canvas2D per-instance overhead.
 */
import * as THREE from "three";
import type { Studio404PrintKind } from "./papercraftCraftPrimitives.ts";

const SVG_TEXTURE_CACHE = new Map<Studio404PrintKind, THREE.CanvasTexture>();

const FALLBACK_BG: Readonly<Record<Studio404PrintKind, string>> = {
  "auditorium-concrete": "#3E3934",
  "lobby-checkerboard": "#DFD1B8",
  "kraft-wood": "#C89F70",
  "theatre-seat-back": "#7B1E26",
  "artdeco-pilaster": "#E9DAC0",
  "artdeco-chandelier": "#DFB86B",
  "artdeco-box-office": "#6E4F38",
  "catwalk-truss": "#3C424B",
  "milk-crate": "#2563EB",
  "scenic-flat-moonlit": "#243554",
  "scenic-flat-studio404": "#7B1E26",
  "standby-go-cue": "#1E7A56",
  "prop-mirror": "#B9C9D4",
  "spark-pit-cutaway": "#2A6664",
  "gobo-blanket": "#2A3A52",
  "brass-floor-pocket": "#C99A56",
};

/**
 * Returns crisp standalone SVG markup for each repeatable Studio 404 cardboard kit piece.
 * Every SVG uses hand-inked `#221712` outlines, pale lit-side lips (`#F7EAD3`),
 * and warm drop shadows (`rgba(58,34,18,0.28)`).
 */
export function buildStudio404CardboardSvg(kind: Studio404PrintKind): {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
} {
  const isTall =
    kind === "scenic-flat-moonlit" ||
    kind === "scenic-flat-studio404" ||
    kind === "artdeco-pilaster" ||
    kind === "artdeco-chandelier" ||
    kind === "prop-mirror";
  const width = 512;
  const height = isTall ? 768 : 512;

  let body = "";
  switch (kind) {
    case "theatre-seat-back":
      body = `
        <rect width="512" height="512" fill="#5A3D2B"/>
        <rect x="26" y="26" width="460" height="460" rx="34" fill="#7B1E26" stroke="#221712" stroke-width="8"/>
        <rect x="48" y="48" width="416" height="416" rx="24" fill="#922630" stroke="#F7EAD3" stroke-width="3" stroke-opacity="0.45"/>
        <g stroke="#3A0B10" stroke-width="8" stroke-linecap="round">
          <line x1="112" y1="68" x2="112" y2="444"/>
          <line x1="184" y1="68" x2="184" y2="444"/>
          <line x1="256" y1="154" x2="256" y2="444"/>
          <line x1="328" y1="68" x2="328" y2="444"/>
          <line x1="400" y1="68" x2="400" y2="444"/>
        </g>
        <g stroke="#F5C6B9" stroke-width="2" stroke-opacity="0.32">
          <line x1="119" y1="68" x2="119" y2="444"/>
          <line x1="191" y1="68" x2="191" y2="444"/>
          <line x1="335" y1="68" x2="335" y2="444"/>
          <line x1="407" y1="68" x2="407" y2="444"/>
        </g>
        <circle cx="256" cy="108" r="34" fill="#C99A56" stroke="#221712" stroke-width="5"/>
        <circle cx="256" cy="108" r="26" fill="none" stroke="#F7EAD3" stroke-width="2" stroke-opacity="0.7"/>
        <text x="256" y="118" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="26" fill="#221712">404</text>
      `;
      break;

    case "artdeco-pilaster":
      body = `
        <rect width="512" height="768" fill="#C89F70"/>
        <rect x="20" y="20" width="472" height="728" fill="#E9DAC0" stroke="#221712" stroke-width="8"/>
        <rect x="34" y="34" width="444" height="114" fill="#C99A56" stroke="#221712" stroke-width="6"/>
        <rect x="64" y="52" width="384" height="76" fill="#E5BD72" stroke="#221712" stroke-width="4"/>
        <g stroke="#221712" stroke-width="5" stroke-linecap="round">
          <line x1="256" y1="124" x2="96" y2="58"/>
          <line x1="256" y1="124" x2="148" y2="58"/>
          <line x1="256" y1="124" x2="202" y2="58"/>
          <line x1="256" y1="124" x2="256" y2="56"/>
          <line x1="256" y1="124" x2="310" y2="58"/>
          <line x1="256" y1="124" x2="364" y2="58"/>
          <line x1="256" y1="124" x2="416" y2="58"/>
        </g>
        <g fill="#D8C4A3" stroke="#221712" stroke-width="4">
          <rect x="62" y="168" width="44" height="456"/>
          <rect x="130" y="168" width="44" height="456"/>
          <rect x="198" y="168" width="44" height="456"/>
          <rect x="270" y="168" width="44" height="456"/>
          <rect x="338" y="168" width="44" height="456"/>
          <rect x="406" y="168" width="44" height="456"/>
        </g>
        <rect x="34" y="642" width="444" height="92" fill="#3A3029" stroke="#221712" stroke-width="6"/>
        <rect x="52" y="658" width="408" height="24" fill="#C99A56" stroke="#221712" stroke-width="3"/>
      `;
      break;

    case "artdeco-chandelier":
      body = `
        <rect width="512" height="768" fill="#C99A56"/>
        <rect x="28" y="34" width="456" height="136" fill="#DFB86B" stroke="#221712" stroke-width="8"/>
        <rect x="68" y="186" width="376" height="208" fill="#F5E2B8" stroke="#221712" stroke-width="8"/>
        <rect x="124" y="410" width="264" height="190" fill="#FFE6A3" stroke="#221712" stroke-width="8"/>
        <rect x="188" y="616" width="136" height="108" fill="#C99A56" stroke="#221712" stroke-width="8"/>
        <g stroke="#221712" stroke-width="6">
          <line x1="120" y1="190" x2="120" y2="390"/>
          <line x1="188" y1="190" x2="188" y2="390"/>
          <line x1="256" y1="190" x2="256" y2="390"/>
          <line x1="324" y1="190" x2="324" y2="390"/>
          <line x1="392" y1="190" x2="392" y2="390"/>
        </g>
      `;
      break;

    case "artdeco-box-office":
      body = `
        <rect width="512" height="512" fill="#594332"/>
        <rect x="18" y="18" width="476" height="476" fill="#6E4F38" stroke="#221712" stroke-width="8"/>
        <rect x="42" y="34" width="428" height="76" fill="#C99A56" stroke="#221712" stroke-width="6"/>
        <text x="256" y="84" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="36" fill="#221712">BOX OFFICE 404</text>
        <rect x="54" y="134" width="404" height="204" fill="#FFE5A8" stroke="#221712" stroke-width="6"/>
        <g fill="#C99A56" stroke="#221712" stroke-width="3">
          <rect x="108" y="138" width="12" height="196"/>
          <rect x="164" y="138" width="12" height="196"/>
          <rect x="220" y="138" width="12" height="196"/>
          <rect x="276" y="138" width="12" height="196"/>
          <rect x="332" y="138" width="12" height="196"/>
          <rect x="388" y="138" width="12" height="196"/>
        </g>
        <path d="M 222 276 A 34 34 0 0 1 290 276 L 290 336 L 222 336 Z" fill="#221712"/>
        <rect x="42" y="360" width="428" height="114" fill="#4A3426" stroke="#221712" stroke-width="6"/>
        <rect x="68" y="384" width="376" height="66" fill="#8C6342" stroke="#221712" stroke-width="4"/>
      `;
      break;

    case "catwalk-truss":
      body = `
        <rect width="512" height="512" fill="#3C424B"/>
        <rect x="0" y="16" width="512" height="68" fill="#4C5561" stroke="#221712" stroke-width="6"/>
        <rect x="0" y="428" width="512" height="68" fill="#4C5561" stroke="#221712" stroke-width="6"/>
        <g stroke="#221712" stroke-width="16">
          <line x1="0" y1="84" x2="128" y2="428"/><line x1="128" y1="84" x2="0" y2="428"/>
          <line x1="128" y1="84" x2="256" y2="428"/><line x1="256" y1="84" x2="128" y2="428"/>
          <line x1="256" y1="84" x2="384" y2="428"/><line x1="384" y1="84" x2="256" y2="428"/>
          <line x1="384" y1="84" x2="512" y2="428"/><line x1="512" y1="84" x2="384" y2="428"/>
        </g>
        <g fill="#C99A56" stroke="#221712" stroke-width="3">
          <circle cx="32" cy="50" r="9"/><circle cx="128" cy="50" r="9"/><circle cx="256" cy="50" r="9"/><circle cx="384" cy="50" r="9"/><circle cx="480" cy="50" r="9"/>
          <circle cx="32" cy="462" r="9"/><circle cx="128" cy="462" r="9"/><circle cx="256" cy="462" r="9"/><circle cx="384" cy="462" r="9"/><circle cx="480" cy="462" r="9"/>
        </g>
      `;
      break;

    case "milk-crate":
      body = `
        <rect width="512" height="512" fill="#1D4ED8"/>
        <rect x="20" y="20" width="472" height="472" fill="#2563EB" stroke="#221712" stroke-width="8"/>
        <rect x="156" y="34" width="200" height="36" rx="10" fill="#0F1E46" stroke="#93C5FD" stroke-width="3"/>
        <g fill="#0F1E46" stroke="#93C5FD" stroke-width="3">
          <rect x="52" y="96" width="54" height="54"/><rect x="132" y="96" width="54" height="54"/><rect x="212" y="96" width="54" height="54"/><rect x="292" y="96" width="54" height="54"/><rect x="372" y="96" width="54" height="54"/>
          <rect x="52" y="182" width="54" height="54"/><rect x="132" y="182" width="54" height="54"/><rect x="212" y="182" width="54" height="54"/><rect x="292" y="182" width="54" height="54"/><rect x="372" y="182" width="54" height="54"/>
          <rect x="52" y="268" width="54" height="54"/><rect x="132" y="268" width="54" height="54"/><rect x="212" y="268" width="54" height="54"/><rect x="292" y="268" width="54" height="54"/><rect x="372" y="268" width="54" height="54"/>
          <rect x="52" y="354" width="54" height="54"/><rect x="132" y="354" width="54" height="54"/><rect x="212" y="354" width="54" height="54"/><rect x="292" y="354" width="54" height="54"/><rect x="372" y="354" width="54" height="54"/>
        </g>
      `;
      break;

    case "scenic-flat-moonlit":
      body = `
        <rect width="512" height="768" fill="#C89F70"/>
        <rect x="22" y="22" width="468" height="724" fill="#F5E7CE" stroke="#221712" stroke-width="8"/>
        <rect x="46" y="46" width="420" height="676" fill="#223352" stroke="#221712" stroke-width="6"/>
        <g fill="#3A527A">
          <circle cx="164" cy="236" r="56"/><circle cx="228" cy="228" r="68"/><circle cx="292" cy="244" r="48"/>
        </g>
        <circle cx="354" cy="172" r="56" fill="#F4CF7B" stroke="#221712" stroke-width="6"/>
        <path d="M 46 500 Q 190 400 350 476 Q 420 444 466 486 L 466 722 L 46 722 Z" fill="#2B4F3B" stroke="#221712" stroke-width="5"/>
        <path d="M 46 566 Q 220 480 356 544 Q 424 512 466 550 L 466 722 L 46 722 Z" fill="#3E6B4E" stroke="#221712" stroke-width="5"/>
        <path d="M 46 632 Q 250 562 370 618 Q 428 594 466 616 L 466 722 L 46 722 Z" fill="#5A8B64" stroke="#221712" stroke-width="5"/>
        <g fill="#C99A56" stroke="#221712" stroke-width="3">
          <circle cx="38" cy="38" r="10"/><circle cx="474" cy="38" r="10"/><circle cx="38" cy="730" r="10"/><circle cx="474" cy="730" r="10"/>
        </g>
      `;
      break;

    case "scenic-flat-studio404":
      body = `
        <rect width="512" height="768" fill="#C89F70"/>
        <rect x="22" y="22" width="468" height="724" fill="#F5E7CE" stroke="#221712" stroke-width="8"/>
        <rect x="46" y="46" width="420" height="676" fill="#7B1E26" stroke="#221712" stroke-width="6"/>
        <g fill="#E8B966">
          <polygon points="256,304 220,90 292,90"/>
          <polygon points="256,304 420,140 456,210"/>
          <polygon points="256,304 456,360 420,430"/>
          <polygon points="256,304 92,140 56,210"/>
          <polygon points="256,304 56,360 92,430"/>
        </g>
        <circle cx="256" cy="304" r="108" fill="#F5E7CE" stroke="#221712" stroke-width="8"/>
        <text x="256" y="290" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="48" fill="#221712">STUDIO</text>
        <text x="256" y="346" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="54" fill="#7B1E26">404</text>
        <rect x="82" y="496" width="348" height="164" fill="#E6D5B8" stroke="#221712" stroke-width="6"/>
        <text x="256" y="564" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="34" fill="#7B1E26">OPENING DAY</text>
        <text x="256" y="616" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="26" fill="#221712">STAGE A · 1979</text>
      `;
      break;

    case "standby-go-cue":
      body = `
        <rect width="512" height="512" fill="#2B2F36" stroke="#221712" stroke-width="10"/>
        <rect x="26" y="32" width="460" height="192" rx="14" fill="#8F1D24" stroke="#221712" stroke-width="6"/>
        <rect x="26" y="268" width="460" height="192" rx="14" fill="#1E7A56" stroke="#221712" stroke-width="6"/>
        <text x="256" y="146" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="58" fill="#FDE68A">STANDBY</text>
        <text x="256" y="382" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="68" fill="#D1FAE5">GO</text>
      `;
      break;

    case "prop-mirror":
      body = `
        <rect width="512" height="768" fill="#594332"/>
        <rect x="36" y="36" width="440" height="696" fill="#B9C9D4" stroke="#221712" stroke-width="8"/>
        <polygon points="80,40 220,40 60,380 40,280" fill="#FFFAF0" fill-opacity="0.45"/>
        <polyline points="380,84 296,224 328,304 220,420" fill="none" stroke="#221712" stroke-width="5"/>
        <g fill="#FFE59E" stroke="#221712" stroke-width="3">
          <circle cx="20" cy="80" r="14"/><circle cx="20" cy="220" r="14"/><circle cx="20" cy="380" r="14"/><circle cx="20" cy="540" r="14"/><circle cx="20" cy="688" r="14"/>
          <circle cx="492" cy="80" r="14"/><circle cx="492" cy="220" r="14"/><circle cx="492" cy="380" r="14"/><circle cx="492" cy="540" r="14"/><circle cx="492" cy="688" r="14"/>
        </g>
      `;
      break;

    case "spark-pit-cutaway":
      body = `
        <rect width="512" height="512" fill="#1E4B4C"/>
        <rect x="26" y="26" width="460" height="460" fill="#2A6664" stroke="#221712" stroke-width="8"/>
        <rect x="54" y="260" width="264" height="152" fill="#8C6342" stroke="#221712" stroke-width="6"/>
        <rect x="84" y="164" width="128" height="96" fill="#222B33" stroke="#221712" stroke-width="6"/>
        <rect x="100" y="184" width="96" height="56" fill="#34D399"/>
        <circle cx="392" cy="356" r="48" fill="none" stroke="#18181B" stroke-width="14"/>
      `;
      break;

    case "gobo-blanket":
      body = `
        <rect width="512" height="512" fill="#C89F70"/>
        <rect x="26" y="26" width="460" height="460" fill="#2A3A52" stroke="#221712" stroke-width="8"/>
        <g stroke="#E6D5B8" stroke-width="3" stroke-opacity="0.28">
          <line x1="30" y1="160" x2="160" y2="30"/><line x1="30" y1="320" x2="320" y2="30"/><line x1="30" y1="480" x2="480" y2="30"/>
          <line x1="190" y1="480" x2="480" y2="190"/><line x1="350" y1="480" x2="480" y2="350"/>
          <line x1="30" y1="350" x2="160" y2="480"/><line x1="30" y1="190" x2="320" y2="480"/><line x1="30" y1="30" x2="480" y2="480"/>
          <line x1="190" y1="30" x2="480" y2="320"/><line x1="350" y1="30" x2="480" y2="160"/>
        </g>
      `;
      break;

    case "brass-floor-pocket":
      body = `
        <rect width="512" height="512" fill="#B88A44"/>
        <rect x="24" y="24" width="464" height="464" fill="#C99A56" stroke="#221712" stroke-width="8"/>
        <rect x="176" y="352" width="160" height="64" rx="8" fill="#6E4F24" stroke="#221712" stroke-width="5"/>
        <text x="256" y="220" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="42" fill="#221712">XLR / TRS</text>
        <text x="256" y="282" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="28" fill="#221712">POCKET 404</text>
      `;
      break;

    case "auditorium-concrete":
      body = `
        <rect width="512" height="512" fill="#3E3934"/>
        <g fill="#48423C">
          <rect x="0" y="0" width="512" height="124"/><rect x="0" y="128" width="512" height="124"/>
          <rect x="0" y="256" width="512" height="124"/><rect x="0" y="384" width="512" height="124"/>
        </g>
        <rect x="176" y="0" width="160" height="512" fill="#6E2026" fill-opacity="0.38"/>
        <rect x="184" y="0" width="6" height="512" fill="#C49856" fill-opacity="0.48"/>
        <rect x="322" y="0" width="6" height="512" fill="#C49856" fill-opacity="0.48"/>
      `;
      break;

    case "lobby-checkerboard":
      body = `
        <rect width="512" height="512" fill="#3A3029"/>
        <g fill="#DFD1B8">
          <rect x="0" y="0" width="128" height="128"/><rect x="256" y="0" width="128" height="128"/>
          <rect x="128" y="128" width="128" height="128"/><rect x="384" y="128" width="128" height="128"/>
          <rect x="0" y="256" width="128" height="128"/><rect x="256" y="256" width="128" height="128"/>
          <rect x="128" y="384" width="128" height="128"/><rect x="384" y="384" width="128" height="128"/>
        </g>
        <g stroke="#B88E4E" stroke-opacity="0.35" stroke-width="2" fill="none">
          <rect x="1" y="1" width="510" height="510"/>
          <line x1="128" y1="0" x2="128" y2="512"/><line x1="256" y1="0" x2="256" y2="512"/><line x1="384" y1="0" x2="384" y2="512"/>
          <line x1="0" y1="128" x2="512" y2="128"/><line x1="0" y1="256" x2="512" y2="256"/><line x1="0" y1="384" x2="512" y2="384"/>
        </g>
      `;
      break;

    case "kraft-wood":
      body = `
        <rect width="512" height="512" fill="#C89F70"/>
        <g fill="#594332" fill-opacity="0.16">
          <rect x="0" y="0" width="512" height="60"/><rect x="0" y="128" width="512" height="60"/>
          <rect x="0" y="256" width="512" height="60"/><rect x="0" y="384" width="512" height="60"/>
        </g>
        <g stroke="#221712" stroke-opacity="0.24" stroke-width="3">
          <line x1="0" y1="64" x2="512" y2="64"/><line x1="0" y1="128" x2="512" y2="128"/>
          <line x1="0" y1="192" x2="512" y2="192"/><line x1="0" y1="256" x2="512" y2="256"/>
          <line x1="0" y1="320" x2="512" y2="320"/><line x1="0" y1="384" x2="512" y2="384"/><line x1="0" y1="448" x2="512" y2="448"/>
        </g>
      `;
      break;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${body}</svg>`;
  return { svg, width, height };
}

/**
 * Returns a cached `THREE.CanvasTexture` backed by crisp 512px SVG vector artwork.
 * Draws an instant matte base color synchronously, then upgrades with the rasterized SVG.
 */
export function getCachedSvgCardboardTexture(
  kind: Studio404PrintKind,
  repeat?: readonly [number, number],
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cached = SVG_TEXTURE_CACHE.get(kind);
  if (cached) {
    if (repeat) cached.repeat.set(repeat[0], repeat[1]);
    return cached;
  }

  const { svg, width, height } = buildStudio404CardboardSvg(kind);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Immediate synchronous matte base fill so frame 0 never flickers black
  ctx.fillStyle = FALLBACK_BG[kind];
  ctx.fillRect(0, 0, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.needsUpdate = true;
  SVG_TEXTURE_CACHE.set(kind, tex);

  if (typeof Image !== "undefined") {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      tex.needsUpdate = true;
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  return tex;
}
