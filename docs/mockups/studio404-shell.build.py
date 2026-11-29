"""Builds docs/mockups/studio404-shell.figcraft. Usage: python3 docs/mockups/studio404-shell.build.py docs/mockups/studio404-shell.stage-render.png /tmp/script.json && figcraft-cli run /tmp/script.json --out docs/mockups/studio404-shell.figcraft"""
import json, sys

STAGE_IMG = sys.argv[1]
OUT = sys.argv[2]
steps = []
n = [0]

def cmd(command, params, as_=None):
    s = {"command": command, "params": params}
    if as_:
        s["as"] = as_
    steps.append(s)
    return as_

def ref(name):
    return {"$ref": name}

def node(type_, parent, x, y, w=None, h=None, name=None, props=None, text=None, as_=None):
    n[0] += 1
    as_ = as_ or f"n{n[0]}"
    p = {"type": type_, "x": x, "y": y, "parent": ref(parent), "select": False}
    if w is not None: p["width"] = w
    if h is not None: p["height"] = h
    if name: p["name"] = name
    if text is not None: p["text"] = text
    if props: p["props"] = props
    return cmd("node.create", p, as_)

def bind(target, var, field="fill"):
    cmd("variable.bind", {"ids": [ref(target)], "field": field, "variable": var})

SANS, MONO, SERIF, MUSIC = "Inter", "JetBrainsMono Nerd Font", "Noto Serif", "Noto Music"

def text(parent, x, y, s, size=12, color="#F4EFE6", font=SANS, style="Regular", name=None, w=None, extra=None, as_=None):
    props = {"fontSize": size, "fill": color, "fontFamily": font, "fontStyle": style}
    if extra: props.update(extra)
    return node("text", parent, x, y, w=w, name=name or s[:40], text=s, props=props, as_=as_)

def rect(parent, x, y, w, h, fill, name, radius=0, stroke=None, as_=None, extra=None):
    props = {"fill": fill, "cornerRadius": radius}
    if stroke:
        props.update({"stroke": stroke, "strokeWeight": 1, "strokeAlign": "inside"})
    if extra: props.update(extra)
    return node("rectangle", parent, x, y, w, h, name=name, props=props, as_=as_)

def frame(parent, x, y, w, h, fill, name, radius=0, stroke=None, as_=None, clip=True):
    props = {"fill": fill, "cornerRadius": radius, "clip": clip}
    if stroke:
        props.update({"stroke": stroke, "strokeWeight": 1, "strokeAlign": "inside"})
    return node("frame", parent, x, y, w, h, name=name, props=props, as_=as_)

# ---------- tokens (values taken from the app's Tailwind hex classes and voiceColors.ts) ----------
cmd("variable.createCollection", {"name": "Studio 404", "modes": ["Dark"]})
TOKENS = {
    "bg/app": "#121110", "bg/panel": "#161513", "bg/raised": "#24211D", "border/default": "#2E2B26",
    "border/strong": "#3B362E", "text/primary": "#F4EFE6", "text/secondary": "#B7AEA0",
    "accent/amber": "#D9A75C", "accent/play": "#34D399", "score/paper": "#FAF5E8", "score/ink": "#2A2118",
    "score/playhead": "#D9453B",
}
for k, v in TOKENS.items():
    cmd("variable.create", {"collection": "Studio 404", "name": k, "type": "color", "value": v})

T = TOKENS
W, H = 1440, 900

# ---------- page + root ----------
cmd("node.create", {"type": "frame", "x": 0, "y": 0, "width": W, "height": H, "name": "Stage room · score right (1440)",
                    "props": {"fill": T["bg/app"], "clip": True}, "select": False}, "root")
bind("root", "bg/app")

# ---------- top transport bar ----------
frame("root", 0, 0, W, 56, T["bg/panel"], "Transport bar", as_="bar", clip=False)
bind("bar", "bg/panel")
rect("bar", 0, 55, W, 1, T["border/default"], "Divider")
text("bar", 20, 12, "STUDIO 404", 18, T["accent/amber"], style="Bold", extra={"letterSpacing": "6%"}, as_="logo")
bind("logo", "accent/amber")
text("bar", 20, 34, "ROBOT CHOIR WORKSTATION", 9, T["text/secondary"], extra={"letterSpacing": "8%"})
rect("bar", 196, 12, 1, 32, T["border/default"], "Sep")
text("bar", 212, 10, "Found Things", 14, T["text/primary"], style="Medium")
text("bar", 212, 30, "D major · 4/4 · 92 BPM", 11, T["text/secondary"])
frame("bar", 360, 14, 104, 28, T["bg/raised"], "New song", radius=6, stroke=T["border/strong"], as_="newsong")
text("newsong", 14, 6, "+ New song", 12, T["text/primary"])
frame("bar", 560, 10, 112, 36, T["accent/play"], "Play (primary)", radius=8, as_="play")
bind("play", "accent/play")
node("vector", "play", 22, 11, 12, 14, name="Play icon", props={"fill": "#0B2A1F"} | {}, as_="playicon")
steps[-1]["params"]["points"] = [[0, 0], [12, 7], [0, 14]]
steps[-1]["params"]["closed"] = True
text("play", 44, 9, "PLAY", 14, "#0B2A1F", style="Bold", extra={"letterSpacing": "6%"})
frame("bar", 680, 10, 36, 36, T["bg/raised"], "Stop", radius=8, stroke=T["border/strong"], as_="stop")
rect("stop", 13, 13, 10, 10, T["text/primary"], "Stop icon", radius=1)
frame("bar", 724, 8, 260, 40, "#0E0D0C", "Timecode", radius=8, stroke=T["border/default"], as_="tc")
text("tc", 14, 7, "00:42 / 02:58", 18, T["accent/amber"], font=MONO, style="Bold")
rect("tc", 160, 18, 84, 4, T["border/strong"], "Progress track", radius=2)
rect("tc", 160, 18, 20, 4, "#38BDF8", "Progress", radius=2)
for i in range(12):
    col = T["accent/play"] if i < 7 else ("#FFD43B" if i < 10 else T["border/strong"])
    rect("bar", 1000 + i * 6, 16, 4, 24, col, f"Meter {i+1}", radius=1)
frame("bar", 1290, 14, 132, 28, T["bg/raised"], "Presets and export", radius=6, stroke=T["border/strong"], as_="presets")
text("presets", 14, 6, "Presets & export", 12, T["text/primary"])

# ---------- left room rail ----------
frame("root", 0, 56, 72, H - 56, T["bg/panel"], "Room rail", as_="rail")
bind("rail", "bg/panel")
rect("rail", 71, 0, 1, H - 56, T["border/default"], "Divider")
ROOMS = ["Stage", "Score", "Cast", "Workshop", "Rig", "FX", "Synth", "Screening"]
for i, room in enumerate(ROOMS):
    on = i == 0
    y = 12 + i * 64
    fr = frame("rail", 6, y, 60, 56, T["bg/raised"] if on else T["bg/panel"], f"Room / {room}", radius=8, as_=f"room{i}")
    if on:
        rect(fr, 0, 10, 3, 36, T["accent/amber"], "Active marker", radius=2)
    rect(fr, 20, 8, 20, 20, "#00000000", "Icon slot", radius=5,
         stroke=T["accent/amber"] if on else T["text/secondary"])
    text(fr, 0, 34, room, 10, T["accent/amber"] if on else T["text/secondary"], style="Medium" if on else "Regular",
         w=60, extra={"textAlign": "center"})

# ---------- stage panel ----------
frame("root", 88, 72, 660, 548, T["bg/panel"], "Stage viewport", radius=12, stroke=T["border/default"], as_="stage")
bind("stage", "bg/panel")
text("stage", 16, 10, "THEATER STAGE · CAM: AUTO", 10, T["accent/amber"], style="Medium", extra={"letterSpacing": "8%"})
text("stage", 470, 10, "Lyrics: bubbles · Cam: auto", 10, T["text/secondary"])
cmd("image.place", {"path": STAGE_IMG, "x": 0, "y": 32, "width": 660, "height": 516, "parent": ref("stage"),
                    "name": "Stage render (placeholder from Google Flow)", "mode": "fill"}, "stageimg")

# ---------- under-stage: cast pills + actions + mix ----------
frame("root", 88, 632, 660, 252, T["bg/panel"], "Stage controls", radius=12, stroke=T["border/default"], as_="ctl")
CAST = [("Neon", "#38CFFF"), ("Cue", "#E8C547"), ("Clank", "#78B8FF"), ("Watt", "#FF4D8D"), ("Gruff", "#FF9F43"),
        ("Tabby", "#2EE6B8"), ("Chip", "#FFD43B"), ("Zap", "#A3E635"), ("Folio", "#F59E0B"), ("Click", "#FBBF24"),
        ("Thrum", "#2DD4BF"), ("Clacker", "#4ADE80"), ("Moonbell", "#67E8F9")]
x, y = 16, 14
for name, col in CAST:
    w = 30 + len(name) * 7
    if x + w > 644:
        x, y = 16, y + 34
    sel = name == "Thrum"
    pf = frame("ctl", x, y, w, 26, "#0F2A26" if sel else T["bg/raised"], f"Cast pill / {name}", radius=13,
               stroke=col if sel else T["border/strong"], as_=f"pill{name}")
    node("ellipse", pf, 10, 9, 8, 8, name="Dot", props={"fill": col})
    text(pf, 22, 5, name, 11, T["text/primary"], style="Medium" if sel else "Regular")
    x += w + 6
x = 16
for a in ["Solo", "Mute", "Save mix", "Sing", "Clap", "Step", "FX"]:
    w = 26 + len(a) * 7
    bf = frame("ctl", x, 94, w, 28, T["bg/panel"], f"Action / {a}", radius=6, stroke=T["border/strong"], as_=f"act{a.replace(' ', '')}")
    text(bf, 13, 7, a, 11, T["text/primary"])
    x += w + 6
rect("ctl", 16, 134, 628, 1, T["border/default"], "Divider")
text("ctl", 16, 144, "MIX", 10, T["text/secondary"], style="Medium", extra={"letterSpacing": "10%"})
KNOBS = [("Master", "100%"), ("Tempo", "100%"), ("Singer vol", "100%"), ("Warmth", "0.32"), ("Tension", "0.52"),
         ("Breath", "0.15"), ("Vibrato", "28¢")]
for i, (k, v) in enumerate(KNOBS):
    cx = 16 + i * 90
    node("ellipse", "ctl", cx + 24, 166, 40, 40, name=f"Knob / {k}",
         props={"fill": "#1B1916", "stroke": T["accent/play"] if i < 3 else T["accent/amber"], "strokeWeight": 2})
    rect("ctl", cx + 43, 170, 2, 14, T["text/primary"], "Pointer", radius=1)
    text("ctl", cx, 212, k, 10, T["text/secondary"], w=88, extra={"textAlign": "center"})
    text("ctl", cx, 226, v, 11, T["accent/amber"], font=MONO, style="Bold", w=88, extra={"textAlign": "center"})

# ---------- score panel (the point of this frame) ----------
frame("root", 764, 72, 660, 812, T["score/paper"], "Score panel (default open)", radius=12, stroke="#D8CDB5", as_="score")
bind("score", "score/paper")
frame("score", 254, 14, 152, 32, "#EFE6D2", "Tabs", radius=8, as_="tabs")
for i, t in enumerate(["Score", "Lyrics"]):
    tf = frame("tabs", 4 + i * 74, 4, 70, 24, T["score/ink"] if i == 0 else "#EFE6D2", f"Tab / {t}", radius=6, as_=f"tab{t}")
    text(tf, 0, 4, t, 12, "#FAF5E8" if i == 0 else "#5E4B3A", style="Medium", w=70, extra={"textAlign": "center"})
rect("score", 24, 60, 612, 736, "#00000000", "Page border", radius=4, extra={"stroke": "#CDBF9F", "strokeWeight": 1})
text("score", 0, 84, "Found Things", 30, T["score/ink"], font=SERIF, w=660, extra={"textAlign": "center"}, as_="title")
bind("title", "score/ink")
text("score", 0, 124, "Studio 404 choir · D major · 92 BPM", 12, "#6B5A48", font=SERIF, w=660, extra={"textAlign": "center"})
# No drawn notes here: the score is engraved by VexFlow from the song's MIDI. Its layout is on the "Score panel" page.
frame("score", 48, 170, 564, 560, "#F3ECDD", "Engraved score area (VexFlow, from MIDI)", radius=8, stroke="#D8CDB5", as_="scorearea")
text("scorearea", 0, 236, "Engraved score", 18, T["score/ink"], font=SERIF, w=564, extra={"textAlign": "center"})
text("scorearea", 40, 268, "Drawn by VexFlow from the song's MIDI. Layout, voices, lyrics, chords and band staves are specified on the Score panel page.", 12, "#6B5A48", font=SERIF, w=484, extra={"textAlign": "center", "lineHeight": "150%"})
text("score", 24, 806 - 30, "Score is open by default and sits beside the stage from 768px wide.", 10, "#8A7860",
     font=SERIF, w=612, extra={"textAlign": "center"})

# moppet slide-out tab on the score's right edge
frame("root", 1406, 300, 30, 132, T["bg/raised"], "Moppet drawer tab", radius=8, stroke=T["border/strong"], as_="mtab")
node("ellipse", "mtab", 11, 12, 8, 8, name="Selected dot", props={"fill": "#2DD4BF"})
text("mtab", 22, 28, "MOPPET · THRUM", 10, T["text/primary"], style="Medium",
     extra={"rotation": 90, "letterSpacing": "8%"}, as_="mtablabel")
cmd("node.set", {"ids": [ref("mtablabel")], "props": {"x": 9, "y": 124}})

# ---------- notes frame for the design agent ----------
cmd("node.create", {"type": "frame", "x": W + 80, "y": 0, "width": 520, "height": H, "name": "Notes for the design agent",
                    "props": {"fill": "#FFFFFF", "clip": True}, "select": False}, "notes")
NOTES = [
    ("Studio 404 · Stage room, score right", 22, "Bold"),
    ("Reference for the unified shell. One app, rooms in the left rail, transport always on top.", 13, "Regular"),
    ("Decisions", 15, "Bold"),
    ("• Score panel is the main right-hand panel and is open by default. Tabs: Score and Lyrics (no Parts tab: one singer is a filter on the score).\n"
     "• Stage and score sit side by side from 768px (today: 1024px, LiveConsole.tsx:164).\n"
     "• Under 768px: a Stage | Score toggle, not a stacked page.\n"
     "• Moppet inspector is a drawer from the tab on the score's edge; it covers the score only while open.\n"
     "• Cast pills, actions and mix sit under the stage so the score keeps full height.\n"
     "• Rooms replace ?inspector, ?cast, ?chimera, rig.html, vfx.html, reader.html. No reloads.", 12, "Regular"),
    ("Real vs placeholder", 15, "Bold"),
    ("• Real: palette (Tailwind hex in LiveConsole / VintageConsoleHeader), singer colours (voiceColors.ts: stage for pills, paper for score ink), cast list, knob names and values, song meta.\n"
     "• Placeholder: the stage render (Google Flow image), icons (empty slots). The score area holds no drawn notes: it is engraved by VexFlow from MIDI (see the Score panel page).\n"
     "• Tokens live in the 'Studio 404' variable collection; the codebase has no CSS variables for them yet, so no code syntax is set.", 12, "Regular"),
    ("Waiting on", 15, "Bold"),
    ("• Real MIDI for the songs, then the score is engraved with the VexFlow features marked needed on the VexFlow features page.", 12, "Regular"),
]
y = 32
for s, size, style in NOTES:
    text("notes", 32, y, s, size, "#1B1916", style=style, w=456, extra={"lineHeight": "150%"})
    lines = sum(1 + len(l) // 74 for l in s.split("\n"))
    y += int(size * 1.5 * lines) + (10 if style == "Bold" else 20)

json.dump(steps, open(OUT, "w"), indent=0)
print(len(steps), "steps")
