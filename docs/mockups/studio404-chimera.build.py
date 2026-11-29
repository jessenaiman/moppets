"""Adds a "CHIMERA components" page to docs/mockups/studio404-shell.figcraft.

The components are the screens of the approved CHIMERA vector-display mockups (docs/mockups/<mode>.html),
cut in VectorCraft: one artboard per screen, exported as SVG (chimera-components/<mode>/*.svg, with
the .vectorcraft file per mode beside them) and rasterised at 2x. See chimera-components/manifest.json.

Usage (from the repo root): python3 docs/mockups/studio404-chimera.build.py /tmp/chimera.json
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
COMP = os.path.join(HERE, "chimera-components")
OUT = sys.argv[1]
MANIFEST = json.load(open(os.path.join(COMP, "manifest.json"), encoding="utf-8"))

steps, counter = [], [0]

def cmd(command, params, as_=None):
    s = {"command": command, "params": params}
    if as_:
        s["as"] = as_
    steps.append(s)
    return as_

def ref(n):
    return {"$ref": n}

def node(type_, parent, x, y, w=None, h=None, name=None, props=None, text=None, as_=None):
    counter[0] += 1
    as_ = as_ or f"c{counter[0]}"
    p = {"type": type_, "x": x, "y": y, "select": False}
    if parent:
        p["parent"] = ref(parent)
    if w is not None: p["width"] = w
    if h is not None: p["height"] = h
    if name: p["name"] = name
    if text is not None: p["text"] = text
    if props: p["props"] = props
    return cmd("node.create", p, as_)

def text(parent, x, y, s, size=12, color="#E6F1FB", style="Regular", w=None, extra=None):
    props = {"fontSize": size, "fill": color, "fontFamily": "Inter", "fontStyle": style}
    if extra: props.update(extra)
    return node("text", parent, x, y, w=w, name=s[:40], text=s, props=props)

def frame(parent, x, y, w, h, fill, name, radius=0, stroke=None, clip=True):
    props = {"fill": fill, "cornerRadius": radius, "clip": clip}
    if stroke:
        props.update({"stroke": stroke, "strokeWeight": 1, "strokeAlign": "inside"})
    return node("frame", parent, x, y, w, h, name=name, props=props)

def image(parent, path, x, y, w, h, name):
    cmd("image.place", {"path": os.path.join(COMP, path), "x": x, "y": y, "width": w, "height": h,
                        "parent": ref(parent), "name": name, "mode": "fit"})

BLUE, BLUE_DIM, FRAME, LABEL = "#4fb6f2", "#1f5f8c", "#133954", "#9cc9e8"

cmd("page.add", {"name": "CHIMERA components"}, "pageChimera")
cmd("page.select", {"id": ref("pageChimera")})
cmd("page.setBackground", {"color": "#05080B"})

COLS, CW, GAP = 4, 420, 24
PAGE_W = COLS * CW + (COLS - 1) * GAP + 80
pages = []
for e in MANIFEST:
    if e["page"] not in pages:
        pages.append(e["page"])
n_comp = sum(1 for e in MANIFEST if e["component"] != "Full Page")

hdr = frame(None, 0, 0, PAGE_W, 150, "#000000", "CHIMERA components · header", stroke=FRAME)
text(hdr, 40, 30, f"CHIMERA components ({n_comp})", 30, BLUE, style="Bold")
text(hdr, 40, 76, "The screens of the approved CHIMERA vector-display mockups (docs/mockups/*.html, drawn from real engine output), "
     "cut in VectorCraft: one artboard per screen, exported as SVG with the Hershey labels as outlines, and as 2x PNG. "
     "Files: docs/mockups/chimera-components/<mode>/, one .vectorcraft per mode, manifest.json.",
     13, LABEL, w=PAGE_W - 80, extra={"lineHeight": "150%"})

y = 190
for page in pages:
    entries = [e for e in MANIFEST if e["page"] == page]
    full = next(e for e in entries if e["component"] == "Full Page")
    comps = [e for e in entries if e is not full]
    rows = (len(comps) + COLS - 1) // COLS
    card_h = 300
    full_h = 330
    sec_h = 60 + full_h + 24 + rows * (card_h + GAP)
    sec = frame(None, 0, y, PAGE_W, sec_h, "#05080B", f"Mode / {full['pageTitle']}", clip=False)
    text(sec, 40, 10, f"{full['pageTitle']} ({len(comps)} components)", 20, BLUE, style="Bold")
    text(sec, 40, 38, f"Source: {full['source']} · VectorCraft: chimera-components/{page}.vectorcraft", 11, LABEL)
    fc = frame(sec, 40, 64, 560, full_h - 10, "#000000", f"{page} / full page", radius=6, stroke=BLUE_DIM)
    image(fc, full["png"], 8, 8, 544, 340 * 0 + 300, f"{page} full page")
    for i, e in enumerate(comps):
        r, col = divmod(i, COLS)
        card = frame(sec, 40 + col * (CW + GAP), 64 + full_h + 24 + r * (card_h + GAP), CW, card_h, "#000000",
                     f"Component / {page} / {e['component']}", radius=6, stroke=FRAME)
        image(card, e["png"], 10, 10, CW - 20, 220, f"{page} / {e['component']}")
        text(card, 12, 240, e["component"], 14, BLUE, style="Bold", w=CW - 24)
        w_pt, h_pt = int(e["rect"][2]), int(e["rect"][3])
        text(card, 12, 262, f"{w_pt} × {h_pt} pt · {os.path.basename(e['svg'])}", 11, LABEL, w=CW - 24)
    y += sec_h + 32

json.dump(steps, open(OUT, "w"), indent=0)
print(len(steps), "steps")
