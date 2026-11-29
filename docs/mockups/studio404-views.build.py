"""Adds three tab views (Score, Parts, Lyrics) to docs/mockups/studio404-shell.figcraft.

Notation images come from score-colour-vexflow.html (VexFlow 5.11, Bravura) rendered headless;
lyrics and singers are read from songs/found.song. Colours from src/choir/voiceColors.ts.

Usage (from the repo root):
  python3 docs/mockups/studio404-views.build.py /tmp/views.json
  figcraft-cli run /tmp/views.json --in docs/mockups/studio404-shell.figcraft --out docs/mockups/studio404-shell.figcraft
"""
import json, os, re, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = sys.argv[1]

def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    return struct.unpack(">II", head[16:24])

# ---------------- real data ----------------
PAPER = {"watt": "#AD1D54", "tabby": "#0B7A5E", "gruff": "#A8560F", "neon": "#0B6E99", "chip": "#8F6A00",
         "folio": "#9A5B04", "clacker": "#15803D"}
STAGE = {"tabby": "#2EE6B8", "chip": "#FFD43B", "gruff": "#FF9F43"}

def read_sections():
    """[(section, [(who, words, is_harmony)])] from songs/found.song; 'choir' lines are the lead (tabby)."""
    lead = "tabby"
    sections, cur = [], None
    for raw in open(os.path.join(ROOT, "songs", "found.song"), encoding="utf-8"):
        line = raw.rstrip("\n")
        if line.startswith("lead:"):
            lead = line.split(":", 1)[1].strip()
        m = re.match(r"^\[(.+)\]$", line.strip())
        if m:
            cur = (m.group(1), [])
            sections.append(cur)
            continue
        m = re.match(r'^\s*(\+\s*)?(?:(\w+)(?:\s*@[\d.]+)?:\s*)?"([^"]+)"', line)
        if m and cur:
            who = m.group(2) or ("choir" if "choir" in cur[0] else lead)
            cur[1].append((who, m.group(3), bool(m.group(1))))
    return sections, lead

SECTIONS, LEAD = read_sections()

# ---------------- script helpers ----------------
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
    as_ = as_ or f"v{counter[0]}"
    p = {"type": type_, "x": x, "y": y, "select": False}
    if parent:
        p["parent"] = ref(parent)
    if w is not None: p["width"] = w
    if h is not None: p["height"] = h
    if name: p["name"] = name
    if text is not None: p["text"] = text
    if props: p["props"] = props
    return cmd("node.create", p, as_)

SANS, SERIF = "Inter", "Noto Serif"

def text(parent, x, y, s, size=12, color="#F4EFE6", font=SANS, style="Regular", w=None, extra=None, as_=None, name=None):
    props = {"fontSize": size, "fill": color, "fontFamily": font, "fontStyle": style}
    if extra: props.update(extra)
    return node("text", parent, x, y, w=w, name=name or s[:40], text=s, props=props, as_=as_)

def frame(parent, x, y, w, h, fill, name, radius=0, stroke=None, as_=None, clip=True):
    props = {"fill": fill, "cornerRadius": radius, "clip": clip}
    if stroke:
        props.update({"stroke": stroke, "strokeWeight": 1, "strokeAlign": "inside"})
    return node("frame", parent, x, y, w, h, name=name, props=props, as_=as_)

def rect(parent, x, y, w, h, fill, name, radius=0, extra=None):
    props = {"fill": fill, "cornerRadius": radius}
    if extra: props.update(extra)
    return node("rectangle", parent, x, y, w, h, name=name, props=props)

INK, PAPER_BG, MUTED = "#2A2118", "#FAF5E8", "#6B5A48"
PANEL_W, PANEL_H, NOTE_W = 920, 1000, 380

def view(index, title, active, explain, panel_h=PANEL_H):
    """Board for one tab: the panel blown up on the left, what it does on the right."""
    x0 = index * (PANEL_W + NOTE_W + 160)
    board = frame(None, x0, 1000, PANEL_W + NOTE_W + 80, panel_h + 120, "#1B1916", f"View {index + 1} · {title}", as_=f"board{index}")
    text(board, 40, 28, f"{index + 1} · {title}", 22, "#F4EFE6", style="Bold")
    panel = frame(board, 40, 80, PANEL_W, panel_h, PAPER_BG, f"{active} panel", radius=12, stroke="#D8CDB5", as_=f"panel{index}")
    tabs = frame(panel, PANEL_W / 2 - 116, 16, 232, 32, "#EFE6D2", "Tabs", radius=8, as_=f"tabs{index}")
    for i, t in enumerate(["Score", "Parts", "Lyrics"]):
        on = t == active
        tf = frame(tabs, 4 + i * 76, 4, 72, 24, INK if on else "#EFE6D2", f"Tab / {t}", radius=6, as_=f"tab{index}{t}")
        text(tf, 0, 4, t, 12, PAPER_BG if on else MUTED, style="Medium", w=72, extra={"textAlign": "center"})
    text(panel, 0, 64, "Found Things", 26, INK, font=SERIF, w=PANEL_W, extra={"textAlign": "center"})
    y = 0
    for heading, body in explain:
        text(board, 40 + PANEL_W + 40, 96 + y, heading, 14, "#D9A75C", style="Bold", w=NOTE_W - 20)
        text(board, 40 + PANEL_W + 40, 120 + y, body, 13, "#E9E2D6", w=NOTE_W - 20, extra={"lineHeight": "150%"})
        y += 44 + 20 * (1 + len(body) // 44 + body.count("\n"))
    return board, panel

def legend(panel, y, who_list, selected=None):
    x = PANEL_W / 2 - 60 * len(who_list)
    for who in who_list:
        on = selected in (None, who)
        pill = frame(panel, x, y, 112, 26, "#EFE6D2" if on else PAPER_BG, f"Singer / {who}", radius=13,
                     stroke=PAPER[who] if selected == who else "#D8CDB5", as_=f"pill{panel}{who}")
        node("ellipse", pill, 12, 9, 8, 8, name="Dot", props={"fill": STAGE.get(who, PAPER[who])})
        text(pill, 26, 5, who.upper() + (" · lead" if who == LEAD else ""), 11, PAPER[who] if on else "#A89A86", style="Bold")
        x += 120

# ---------------- 1 · Score ----------------
_, p1 = view(0, "Score: the whole choir", "Score", [
    ("What it shows", "Every singer in the section on one bracketed system, top to bottom by pitch: Chip's harmony, Tabby's lead, Gruff's low line."),
    ("Colour coding", "Each singer's notes, stems, beams, staff lines and lyrics use their paper ink from voiceColors.ts. The lead's lyrics are bold."),
    ("Shared", "Chord symbols sit once above the top staff. Bar numbers count the whole song."),
    ("In the app", "ChoirScore.tsx (MusicRack shows it by default)."),
], panel_h=900)
legend(p1, 104, ["chip", "tabby", "gruff"])
img = os.path.join(HERE, "engr-score.png")
w, h = png_size(img)
iw = PANEL_W - 40
cmd("image.place", {"path": img, "x": 20, "y": 146, "width": iw, "height": round(iw * h / w), "parent": ref(p1),
                    "name": "Engraved chorus (VexFlow 5.11, from found.song)", "mode": "fit"})

# ---------------- 2 · Parts ----------------
_, p2 = view(1, "Parts: one singer's line", "Parts", [
    ("What it shows", "Only the selected singer's staff, larger, so a single voice can read and follow along."),
    ("Choosing the singer", "The singer pills pick whose part is shown. Picking a moppet on stage picks it here too."),
    ("Kept from the score", "Same ink, key, bar numbers and chord symbols, so switching tabs never moves the music."),
    ("In the app", "PartRack in MusicRack.tsx. It follows the current line while playing."),
], panel_h=520)
legend(p2, 104, ["chip", "tabby", "gruff"], selected="tabby")
img = os.path.join(HERE, "engr-part.png")
w, h = png_size(img)
cmd("image.place", {"path": img, "x": 20, "y": 146, "width": iw, "height": round(iw * h / w), "parent": ref(p2),
                    "name": "Engraved Tabby part (VexFlow 5.11, from found.song)", "mode": "fit"})

# ---------------- 3 · Lyrics ----------------
_, p3 = view(2, "Lyrics: words only", "Lyrics", [
    ("What it shows", "The whole song as words, in order, with each line in the colour of whoever sings it."),
    ("Choir lines", "In the chorus the lead line is bold and the harmony singers are named under it."),
    ("Why", "For speaking parts, rehearsal and quick reading. No notation, so it fits any width."),
    ("Source", "Read straight from songs/found.song: sections, singers and words."),
], panel_h=810)
y = 110
SHOW = [s for s in SECTIONS if not s[0].startswith("repeat")][:4]
for name, rows in SHOW:
    text(p3, 60, y, name.upper(), 11, MUTED, style="Bold", extra={"letterSpacing": "10%"})
    y += 24
    seen = set()
    for who, words, harmony in rows:
        if harmony:
            continue
        if words in seen:
            continue
        seen.add(words)
        harmonies = [w for w, wd, hm in rows if hm and wd == words]
        singer = "tabby" if who == "choir" else who
        colour = PAPER.get(singer, INK)
        text(p3, 60, y, singer.upper(), 11, colour, style="Bold", w=90)
        text(p3, 160, y - 3, words, 17, colour, font=SERIF, style="Bold" if who == "choir" else "Regular", w=680)
        y += 28
        if harmonies:
            text(p3, 160, y - 6, "with " + ", ".join(h.capitalize() for h in harmonies), 11, MUTED, font=SERIF, extra={"fontStyle": "Italic"} if False else None)
            y += 16
    y += 18
    if y > PANEL_H - 80:
        break

json.dump(steps, open(OUT, "w"), indent=0)
print(len(steps), "steps;", len(SECTIONS), "sections read")
