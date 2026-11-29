"""Builds docs/mockups/img2threejs-showcase/img2threejs.figcraft: the img2threejs showcase as a catalogue.

The images (reference inputs and README renders from github.com/img2threejs/img2threejs-showcase) show
third-party characters and products, so they live in the git-ignored folder img2threejs-showcase/ and so
does the FigCraft file that embeds them. This script is tracked; the images and its output are not.

Usage (from the repo root):
  python3 docs/mockups/img2threejs.build.py /tmp/i2t.json
  figcraft-cli run /tmp/i2t.json --out docs/mockups/img2threejs-showcase/img2threejs.figcraft
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SHOW = os.path.join(HERE, "img2threejs-showcase")
OUT = sys.argv[1]
MANIFEST = json.load(open(os.path.join(SHOW, "manifest.json"), encoding="utf-8"))
RENDER_ALIASES = {"warm-modern-house": "renders/warm-modern-house-viewer.webp"}
for e in MANIFEST:
    if not e["render"] and e["demo"] in RENDER_ALIASES and os.path.exists(os.path.join(SHOW, RENDER_ALIASES[e["demo"]])):
        e["render"] = RENDER_ALIASES[e["demo"]]

steps, counter = [], [0]

def cmd(command, params, as_=None):
    s = {"command": command, "params": params}
    if as_:
        s["as"] = as_
    steps.append(s)
    return as_

def ref(n):
    return {"$ref": n}

def node(type_, parent, x, y, w=None, h=None, name=None, props=None, text=None):
    counter[0] += 1
    as_ = f"i{counter[0]}"
    p = {"type": type_, "x": x, "y": y, "select": False}
    if parent:
        p["parent"] = ref(parent)
    if w is not None: p["width"] = w
    if h is not None: p["height"] = h
    if name: p["name"] = name
    if text is not None: p["text"] = text
    if props: p["props"] = props
    return cmd("node.create", p, as_)

def text(parent, x, y, s, size=12, color="#1C1917", style="Regular", w=None, extra=None):
    props = {"fontSize": size, "fill": color, "fontFamily": "Inter", "fontStyle": style}
    if extra: props.update(extra)
    return node("text", parent, x, y, w=w, name=s[:40], text=s, props=props)

def frame(parent, x, y, w, h, fill, name, radius=0, stroke=None):
    props = {"fill": fill, "cornerRadius": radius, "clip": True}
    if stroke:
        props.update({"stroke": stroke, "strokeWeight": 1, "strokeAlign": "inside"})
    return node("frame", parent, x, y, w, h, name=name, props=props)

def image(parent, rel, x, y, w, h, name):
    cmd("image.place", {"path": os.path.join(SHOW, rel), "x": x, "y": y, "width": w, "height": h,
                        "parent": ref(parent), "name": name, "mode": "fit"})

cmd("page.rename", {"name": "img2threejs demos"})
cmd("page.setBackground", {"color": "#EEF1F4"})

COLS, CW, CH, GAP = 4, 440, 400, 24
PAGE_W = COLS * CW + (COLS - 1) * GAP + 80
with_render = sum(1 for e in MANIFEST if e["render"])

hdr = frame(None, 0, 0, PAGE_W, 420, "#0F172A", "img2threejs · header")
text(hdr, 40, 30, f"img2threejs showcase ({len(MANIFEST)} reference images)", 30, "#F8FAFC", style="Bold")
text(hdr, 40, 76, "Each card is one img2threejs demo: the reference image it was built from and, where the showcase README has one, "
     "the Three.js result. The result is a TypeScript createXModel() factory returning a THREE.Group with root.userData.sculptRuntime "
     "(nodes, sockets, colliders, destructionGroups); Studio 404's own are in src/stage/proceduralRegistry.ts. "
     "Images: github.com/img2threejs/img2threejs-showcase, kept local only (third-party characters and products).",
     13, "#CBD5E1", w=PAGE_W - 520, extra={"lineHeight": "150%"})
image(hdr, "renders/hero-gallery.webp", PAGE_W - 460, 30, 420, 360, "Showcase gallery (README hero)")
text(hdr, 40, 190, f"{with_render} with a README render  ·  {sum(1 for e in MANIFEST if e['inShowcase'])} with a demo folder in src/demos  ·  "
     f"{sum(1 for e in MANIFEST if not e['inShowcase'])} reference only", 13, "#F8FAFC", style="Bold")

y = 460
ordered = sorted(MANIFEST, key=lambda e: (e["render"] is None, not e["inShowcase"], e["demo"]))
rows = (len(ordered) + COLS - 1) // COLS
grid = frame(None, 0, y, PAGE_W, rows * (CH + GAP) + 40, "#EEF1F4", "Demos")
for i, e in enumerate(ordered):
    r, col = divmod(i, COLS)
    card = frame(grid, 40 + col * (CW + GAP), r * (CH + GAP), CW, CH, "#FFFFFF", f"Demo / {e['demo']}", radius=10,
                 stroke="#2563EB" if e["render"] else "#CBD5E1")
    if e["render"]:
        image(card, e["reference"], 10, 10, (CW - 30) / 2, 260, f"{e['demo']} / reference")
        image(card, e["render"], 20 + (CW - 30) / 2, 10, (CW - 30) / 2, 260, f"{e['demo']} / result")
        text(card, 10, 274, "Reference", 10, "#64748B")
        text(card, 20 + (CW - 30) / 2, 274, "Three.js result", 10, "#2563EB", style="Bold")
    else:
        image(card, e["reference"], 10, 10, CW - 20, 270, f"{e['demo']} / reference")
        text(card, 10, 284, "Reference", 10, "#64748B")
    text(card, 12, 304, e["title"], 15, "#0F172A", style="Bold", w=CW - 24, extra={"maxLines": 1})
    text(card, 12, 328, e["demo"] + ("  ·  src/demos/" + e["demo"] if e["inShowcase"] else "  ·  reference only"), 11, "#475569", w=CW - 24)
    text(card, 12, 350, e["live"], 11, "#2563EB", w=CW - 24)

json.dump(steps, open(OUT, "w"), indent=0)
print(len(steps), "steps")
