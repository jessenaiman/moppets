const DARK_PARCHMENT = "#F0E6D2";
const DARK_BRASS = "#D9A453";
const PAPER_INK = "#1E1914";

function isBlackOrUnset(raw: string | null): boolean {
  if (!raw) return true;
  const s = raw.trim().toLowerCase();
  if (s === "none" || s === "transparent") return false;
  if (s === "black" || s === "#000" || s === "#000000" || s === "null") return true;
  const m = s.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/);
  if (m) return Number(m[1]) < 36 && Number(m[2]) < 36 && Number(m[3]) < 36;
  const h = s.match(/^#([0-9a-f]{6})$/);
  if (h) {
    const r = parseInt(h[1]!.slice(0, 2), 16);
    const g = parseInt(h[1]!.slice(2, 4), 16);
    const b = parseInt(h[1]!.slice(4, 6), 16);
    return r < 36 && g < 36 && b < 36;
  }
  return false;
}

function findMarkBoxRect(text: SVGTextElement): SVGRectElement | null {
  let prev: Element | null = text.previousElementSibling;
  for (let hops = 0; hops < 3 && prev; hops++, prev = prev.previousElementSibling) {
    const tag = prev.tagName.toLowerCase();
    if (tag === "rect") {
      const fill = (prev.getAttribute("fill") ?? "none").toLowerCase();
      const rawStroke = (prev.getAttribute("stroke") ?? "").trim().toLowerCase();
      const strokeOk = rawStroke === "" || rawStroke === "null" || rawStroke === DARK_BRASS.toLowerCase() || rawStroke === PAPER_INK.toLowerCase() || isBlackOrUnset(rawStroke);
      if ((fill === "none" || fill === "transparent") && strokeOk) {
        return prev as SVGRectElement;
      }
      return null;
    }
    if (tag === "path" && (prev.getAttribute("d") ?? "").trim() !== "") {
      return null;
    }
  }
  return null;
}

function fixRehearsalMarkBoxes(svg: SVGSVGElement, isDark: boolean): void {
  const boxStroke = isDark ? DARK_BRASS : PAPER_INK;
  for (const text of svg.querySelectorAll("text")) {
    const rect = findMarkBoxRect(text);
    if (!rect) continue;
    let pb: DOMRect;
    let tb: DOMRect;
    try {
      pb = rect.getBBox();
      tb = text.getBBox();
    } catch {
      continue;
    }
    if (pb.width < 8 || pb.height < 8 || pb.height > 48 || tb.width < 2) continue;
    if (Math.abs(pb.x - tb.x) > 36 || Math.abs(pb.y - tb.y) > 28) continue;
    const padX = 8;
    const padY = 4;
    const x1 = Math.min(pb.x, tb.x - padX);
    const y1 = Math.min(pb.y, tb.y - padY);
    const x2 = Math.max(pb.x + pb.width, tb.x + tb.width + padX);
    const y2 = Math.max(pb.y + pb.height, tb.y + tb.height + padY);
    rect.setAttribute("x", x1.toFixed(1));
    rect.setAttribute("y", y1.toFixed(1));
    rect.setAttribute("width", (x2 - x1).toFixed(1));
    rect.setAttribute("height", (y2 - y1).toFixed(1));
    rect.setAttribute("fill", "none");
    rect.setAttribute("stroke", boxStroke);
    rect.setAttribute("stroke-width", "1");
    rect.style.stroke = boxStroke;
    if (isDark) {
      text.setAttribute("fill", DARK_BRASS);
      text.style.fill = DARK_BRASS;
    }
  }
}

export function polishRenderedScoreSvg(svg: SVGSVGElement, surface: "paper" | "dark"): void {
  const isDark = surface === "dark";
  fixRehearsalMarkBoxes(svg, isDark);
  if (!isDark) return;
  for (const text of svg.querySelectorAll("text")) {
    const inHeading = Boolean(text.closest(".vf-score-heading"));
    const attrFill = text.getAttribute("fill");
    const compFill = typeof getComputedStyle === "function" ? getComputedStyle(text).fill : null;
    if (inHeading || (isBlackOrUnset(attrFill) && isBlackOrUnset(compFill))) {
      text.setAttribute("fill", DARK_PARCHMENT);
      text.style.fill = DARK_PARCHMENT;
    }
  }
  for (const el of svg.querySelectorAll<SVGElement>("path[stroke], line[stroke], rect[stroke]")) {
    const s = el.getAttribute("stroke");
    if (s && s !== "none" && s !== "null" && isBlackOrUnset(s)) {
      el.setAttribute("stroke", DARK_BRASS);
      el.style.stroke = DARK_BRASS;
    }
  }
}
