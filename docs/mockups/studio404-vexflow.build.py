"""Adds two pages to docs/mockups/studio404-shell.figcraft:

  "VexFlow features": all 81 features from https://vexflow.com/features/ with their real diagrams
                      (vexflow-features/*.png, manifest.json) and their status in this app (status.json).
  "Score panel":      the Studio 404 score panel specified only from those features, each region
                      showing the diagrams it is built from. No drawn notes: the music comes from MIDI.

Usage (from the repo root), after studio404-shell.build.py:
  python3 docs/mockups/studio404-vexflow.build.py /tmp/vexflow.json
"""
import json, os, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FEAT = os.path.join(HERE, "vexflow-features")
OUT = sys.argv[1]

MANIFEST = json.load(open(os.path.join(FEAT, "manifest.json"), encoding="utf-8"))
STATUS = json.load(open(os.path.join(FEAT, "status.json"), encoding="utf-8"))
BY_NAME = {c["name"]: c for c in MANIFEST}

def png_size(path):
    with open(path, "rb") as f:
        return struct.unpack(">II", f.read(24)[16:24])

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
    as_ = as_ or f"x{counter[0]}"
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

def text(parent, x, y, s, size=12, color="#1C1917", style="Regular", w=None, extra=None, name=None, font=SANS):
    props = {"fontSize": size, "fill": color, "fontFamily": font, "fontStyle": style}
    if extra: props.update(extra)
    return node("text", parent, x, y, w=w, name=name or s[:40], text=s, props=props)

def frame(parent, x, y, w, h, fill, name, radius=0, stroke=None, as_=None, clip=True):
    props = {"fill": fill, "cornerRadius": radius, "clip": clip}
    if stroke:
        props.update({"stroke": stroke, "strokeWeight": 1, "strokeAlign": "inside"})
    return node("frame", parent, x, y, w, h, name=name, props=props, as_=as_)

def diagram(parent, feature, x, y, w, h, name=None):
    c = BY_NAME[feature]
    cmd("image.place", {"path": os.path.join(FEAT, c["file"]), "x": x, "y": y, "width": w, "height": h,
                        "parent": ref(parent), "name": name or f"VexFlow diagram / {feature}", "mode": "fit"})

CHIP = {
    "used":    ("In the app",       "#166534", "#DCFCE7"),
    "partial": ("Done by hand",     "#92400E", "#FEF3C7"),
    "needed":  ("Needed",           "#1E40AF", "#DBEAFE"),
    "later":   ("Not needed now",   "#57534E", "#E7E5E4"),
}

def chip(parent, x, y, status):
    label, fg, bg = CHIP[status]
    w = 16 + len(label) * 6.6
    f = frame(parent, x, y, w, 20, bg, f"Status / {label}", radius=10)
    text(f, 8, 3, label, 11, fg, style="Bold")
    return w

# =====================================================================================
# Page 2 · VexFlow features (all 81)
# =====================================================================================
cmd("page.add", {"name": "VexFlow features"}, "pageFeatures")
cmd("page.select", {"id": ref("pageFeatures")})
cmd("page.setBackground", {"color": "#E9E4DA"})

COLS, CW, CH, GAP = 6, 300, 318, 20
PAGE_W = COLS * CW + (COLS - 1) * GAP + 80
counts = {k: sum(1 for c in MANIFEST if STATUS[c["name"]][0] == k) for k in CHIP}

hdr = frame(None, 0, 0, PAGE_W, 150, "#1C1917", "VexFlow features · header", radius=0)
text(hdr, 40, 30, "VexFlow features (81)", 30, "#F5F5F4", style="Bold")
text(hdr, 40, 76, "Every feature on vexflow.com/features with its own diagram, and whether the Studio 404 score uses it. "
     "Statuses come from the VexFlow calls in StaffEditor.tsx, sharedStaff.ts, MusicRack.tsx and songbook/StaticLeadSheet.tsx (VexFlow 5.11.0 installed).",
     13, "#D6D3D1", w=PAGE_W - 80, extra={"lineHeight": "150%"})
x = 40
for k in ["used", "partial", "needed", "later"]:
    w = chip(hdr, x, 116, k)
    text(hdr, x + w + 6, 118, str(counts[k]), 13, "#F5F5F4", style="Bold")
    x += w + 40

y = 190
categories = []
for c in MANIFEST:
    if c["category"] not in categories:
        categories.append(c["category"])
for cat in categories:
    cards = [c for c in MANIFEST if c["category"] == cat]
    rows = (len(cards) + COLS - 1) // COLS
    sec_h = 56 + rows * (CH + GAP)
    sec = frame(None, 0, y, PAGE_W, sec_h, "#E9E4DA", f"Section / {cat}", clip=False)
    text(sec, 40, 8, f"{cat} ({len(cards)})", 20, "#1C1917", style="Bold")
    for i, c in enumerate(cards):
        r, col = divmod(i, COLS)
        status, note = STATUS[c["name"]]
        card = frame(sec, 40 + col * (CW + GAP), 52 + r * (CH + GAP), CW, CH, "#FFFFFF",
                     f"Feature / {c['name']}", radius=10, stroke="#D6D3D1" if status == "later" else CHIP[status][1])
        diagram(card, c["name"], 10, 10, CW - 20, 150)
        text(card, 12, 170, c["name"], 14, "#1C1917", style="Bold", w=CW - 24)
        text(card, 12, 192, c["desc"], 11, "#57534E", w=CW - 24, extra={"lineHeight": "140%", "maxLines": 4})
        chip(card, 12, CH - 54, status)
        if note:
            text(card, 12, CH - 28, note, 10, "#78716C", w=CW - 24, extra={"maxLines": 2})
    y += sec_h + 24

# =====================================================================================
# Page 3 · Score panel, specified from the features
# =====================================================================================
cmd("page.add", {"name": "Score panel"}, "pageScore")
cmd("page.select", {"id": ref("pageScore")})
cmd("page.setBackground", {"color": "#1B1916"})

PW = 1000          # panel width
REGIONS = [
    ("Header", "Title, tempo and the song's sections, so the ensemble can find their place.",
     ["Tempo marks", "Rehearsal marks"], "Tempo from the song (92 BPM). Rehearsal marks from the song file's [verse], [chorus], [bridge]."),
    ("Choir, condensed", "Every singer on shared staves, each singer's notes in their own ink. Where singers move together they share notes; where they divide they become separate voices.",
     ["Condensed scores", "Multiple voices", "Piano grand staff", "Chords"],
     "Publication with condense.players = the singers in the section. Ink per singer with setStyle (voiceColors.ts). Octaves as the app sings them (songbook.ts)."),
    ("Words and harmony", "Syllables under the notes on aligned verse rows, chord changes above.",
     ["Multiple verses", "Lyric elision", "Chord symbols", "Jazz lead sheets"],
     "compose() with note ids: verses for syllables (hyphenAfter), chords for the song's chord line."),
    ("Band", "The band under the choir: drum kit from the MIDI drum channel, bass on tab or staff.",
     ["Drum-set notation", "Single-line percussion", "Alternative noteheads", "Guitar tablature"],
     "PercussionMap for kick, snare, hi-hat and claps; x noteheads for cymbals and claps."),
    ("Expression", "How to sing and play it.",
     ["Dynamics", "Hairpins", "Phrase slurs", "Articulations"],
     "Only where the MIDI or song file carries it."),
    ("Song structure", "Repeats and rests without wasting space.",
     ["Repeat endings", "Barlines and repeats", "Multimeasure rests", "Tied notes"],
     "[repeat chorus] becomes repeat barlines or endings; singers who sit out get a multimeasure rest."),
    ("Fitting the app", "Fits the panel, reflows when it narrows, follows the playhead, shows one singer when asked.",
     ["Responsive sheets", "System breaks", "Optical spacing", "Accessible score navigation", "Extracted parts", "Portable SVG"],
     "Extracted parts replaces the old Parts tab: picking a singer shows only their line from the same source."),
]
TH_W, TH_H = 200, 112
row_h = TH_H + 44
panel_h = 120 + sum(row_h + (row_h if len(r[2]) > 4 else 0) + 70 for r in REGIONS)

board = frame(None, 0, 0, PW + 560, panel_h + 140, "#1B1916", "Score panel · built from VexFlow features")
text(board, 40, 28, "Score panel · built only from VexFlow features", 24, "#F4EFE6", style="Bold")
text(board, 40, 64, "Each region lists the VexFlow features it uses, with their real diagrams from vexflow.com. "
     "The music itself comes from the song's MIDI; nothing on this page is a drawn note.", 13, "#B7AEA0", w=PW, extra={"lineHeight": "150%"})

panel = frame(board, 40, 110, PW, panel_h, "#FAF5E8", "Score panel", radius=12, stroke="#D8CDB5")
tabs = frame(panel, PW / 2 - 76, 16, 152, 32, "#EFE6D2", "Tabs", radius=8)
for i, t in enumerate(["Score", "Lyrics"]):
    tf = frame(tabs, 4 + i * 74, 4, 70, 24, "#2A2118" if i == 0 else "#EFE6D2", f"Tab / {t}", radius=6)
    text(tf, 0, 4, t, 12, "#FAF5E8" if i == 0 else "#5E4B3A", style="Medium", w=70, extra={"textAlign": "center"})
filt = frame(panel, PW / 2 - 200, 62, 400, 28, "#EFE6D2", "Singer filter (Extracted parts)", radius=14)
for i, (label, ink) in enumerate([("All singers", "#2A2118"), ("Chip", "#8F6A00"), ("Tabby", "#0B7A5E"), ("Gruff", "#A8560F")]):
    sf = frame(filt, 4 + i * 98, 3, 94, 22, "#2A2118" if i == 0 else "#EFE6D2", f"Filter / {label}", radius=11)
    text(sf, 0, 4, label, 11, "#FAF5E8" if i == 0 else ink, style="Bold", w=94, extra={"textAlign": "center"})

ry = 110
for title, what, feats, how in REGIONS:
    lines = 2 if len(feats) > 4 else 1
    rh = 70 + lines * row_h
    reg = frame(panel, 20, ry, PW - 40, rh - 10, "#FFFFFF", f"Region / {title}", radius=8, stroke="#E5DCC8")
    text(reg, 16, 12, title, 15, "#2A2118", style="Bold")
    text(reg, 200, 14, what, 12, "#5E4B3A", w=PW - 40 - 216, extra={"lineHeight": "140%", "maxLines": 2})
    for i, f in enumerate(feats):
        r, col = divmod(i, 4)
        tx, ty = 16 + col * (TH_W + 26), 56 + r * row_h
        diagram(reg, f, tx, ty, TH_W, TH_H)
        status = STATUS[f][0]
        text(reg, tx, ty + TH_H + 6, f, 11, "#2A2118", style="Bold", w=TH_W - 8)
        text(reg, tx, ty + TH_H + 22, CHIP[status][0], 10, CHIP[status][1], style="Bold")
    ry += rh

# right column: where the data comes from
col = frame(board, PW + 80, 110, 440, 620, "#24211D", "Data flow", radius=12, stroke="#3B362E")
text(col, 24, 22, "Where the music comes from", 16, "#D9A75C", style="Bold")
FLOW = [
    ("Song MIDI", "One track per singer and the band channels (arriving shortly)."),
    ("Players", "Each singer's track becomes a player with an id, a name and measures."),
    ("Choir staves", "Publication condenses the section's singers onto shared staves."),
    ("Drum staff", "The drum channel maps through PercussionMap to kit pieces."),
    ("Words and chords", "From songs/*.song: syllables become verses and the chord line becomes chord symbols, joined to notes by id."),
    ("Ink", "setStyle on each player's notes with its colour from voiceColors.ts; everything else uses the score's default ink."),
    ("One singer", "Extracted parts from the same source, chosen with the singer filter."),
]
fy = 64
for head, body in FLOW:
    text(col, 24, fy, head, 13, "#F4EFE6", style="Bold")
    text(col, 24, fy + 20, body, 12, "#B7AEA0", w=392, extra={"lineHeight": "145%"})
    fy += 34 + 18 * (1 + len(body) // 58)

json.dump(steps, open(OUT, "w"), indent=0)
print(len(steps), "steps")
