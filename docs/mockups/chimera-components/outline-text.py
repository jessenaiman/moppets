"""Turn the Hershey <text> in docs/mockups/<page>.html into glyph paths, for VectorCraft.

The CHIMERA mockups set labels in AVHershey Simplex (docs/mockups/gen/fonts). Its Light face has
hairline outlines (0.2 pt) that browsers thicken when rasterising text but vector tools draw at
their true width, so small labels vanish. This writes source/<page>.svg with each Hershey label as
glyph outlines read from the OTF, filled and given a 0.45 pt stroke in the same colour (Light) so it
reads as the browser draws it. Other text (IPA in DejaVu Sans) is left as text.

Usage: uv run --with fonttools python docs/mockups/chimera-components/outline-text.py
"""
import html
import os
import re

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
MOCKUPS = os.path.dirname(HERE)
FONTS = os.path.join(MOCKUPS, "gen", "fonts")
PAGES = ["play", "speak", "sing", "beatbox", "bestiary", "index"]
LIGHT_STROKE = 0.45

FACES = {}
for weight, file in (("l", "AVHersheySimplexLight.otf"), ("m", "AVHersheySimplexMedium.otf")):
    font = TTFont(os.path.join(FONTS, file))
    FACES[weight] = (font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm, font["hmtx"])


def attr(tag, name, default=None):
    m = re.search(rf'\s{name}="([^"]*)"', tag)
    return m.group(1) if m else default


def outline(tag, content):
    cls = (attr(tag, "class", "") or "").split()
    if "ipa" in cls:
        return None
    face = "m" if "m" in cls else "l"
    glyphs, cmap, upm, hmtx = FACES[face]
    text = html.unescape(re.sub(r"<[^>]+>", "", content))
    size = float(attr(tag, "font-size", "16"))
    spacing = float(attr(tag, "letter-spacing", "0") or 0)
    x, y = float(attr(tag, "x", "0")), float(attr(tag, "y", "0"))
    scale = size / upm
    advances = []
    for ch in text:
        name = cmap.get(ord(ch))
        advances.append((name, (hmtx[name][0] if name else upm * 0.5) * scale))
    total = sum(a for _, a in advances) + spacing * len(advances)
    anchor = attr(tag, "text-anchor", "start")
    if anchor == "middle":
        x -= total / 2
    elif anchor == "end":
        x -= total
    pen = SVGPathPen(glyphs)
    for name, adv in advances:
        if name and name in glyphs:
            glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
        x += adv + spacing
    d = pen.getCommands()
    if not d:
        return ""
    fill = attr(tag, "fill", "#fff")
    extra = ""
    for name in ("opacity", "fill-opacity", "transform"):
        v = attr(tag, name)
        if v is not None:
            extra += f' {name}="{v}"'
    stroke = f' stroke="{fill}" stroke-width="{LIGHT_STROKE}" stroke-linejoin="round"' if face == "l" else ""
    label = html.escape(text, quote=True)
    return f'<path d="{d}" fill="{fill}" fill-rule="nonzero"{stroke}{extra}><title>{label}</title></path>'


os.makedirs(os.path.join(HERE, "source"), exist_ok=True)
for page in PAGES:
    src = open(os.path.join(MOCKUPS, f"{page}.html"), encoding="utf-8").read()
    svg = src[src.index("<svg"):src.index("</svg>") + 6]
    kept = [0]

    def replace(m):
        out = outline(m.group(1), m.group(2))
        if out is None:
            kept[0] += 1
            return m.group(1)[:-1] + ' font-family="DejaVu Sans">' + m.group(2) + "</text>"
        return out

    svg, n = re.subn(r"(<text\b[^>]*>)(.*?)</text>", replace, svg, flags=re.S)
    with open(os.path.join(HERE, "source", f"{page}.svg"), "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n' + svg + "\n")
    print(f"{page:9} {n - kept[0]} labels outlined, {kept[0]} IPA kept as text")
