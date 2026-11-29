/**
 * Generates a self-contained single-file HTML screening & playback app (`out/export/moppet-choir-app.html`)
 * wired to the uploaded Google Drive MP4 file IDs (plus optional local MP4 fallback when opened next to files).
 *
 * Reads song metadata & lyrics directly from `songs/*.song` so every lyric line, BPM, key, and
 * Studio 404 character color stays faithful to source files.
 *
 * Usage:
 *   node tools/build-drive-app.ts [--manifest out/export/drive-manifest.json] [--out out/export/moppet-choir-app.html]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const VOICE_COLORS: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  const src = readFileSync(resolve("src/choir/voiceColors.ts"), "utf8");
  for (const m of src.matchAll(/([a-z0-9]+):\s*\{\s*stage:\s*"(#[0-9a-fA-F]{6})"/g)) {
    map[m[1]!] = m[2]!;
  }
  return map;
})();

export interface DriveVideoEntry {
  id: string;
  songFile?: string;
  title: string;
  eyebrow: string;
  description: string;
  localFile: string;
  driveFileId: string;
  driveUrl: string;
  resolution: string;
  fps: string;
  codec: string;
  durationLabel: string;
}

interface ParsedLyricLine {
  section: string;
  speaker: string;
  text: string;
  color: string;
}

interface ParsedSongInfo {
  bpm: string;
  key: string;
  cast: Array<{ id: string; color: string }>;
  lyrics: ParsedLyricLine[];
}

function colorFor(speaker: string): string {
  const k = speaker.toLowerCase().replace(/[^a-z0-9]/g, "");
  return VOICE_COLORS[k] ?? "#d8b26c";
}

function parseSongSummary(songFilePath: string): ParsedSongInfo {
  if (!existsSync(songFilePath)) {
    return { bpm: "—", key: "—", cast: [], lyrics: [] };
  }
  const raw = readFileSync(songFilePath, "utf8");
  let bpm = "—";
  let key = "—";
  let section = "intro";
  const castSet = new Set<string>();
  const lyrics: ParsedLyricLine[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const kv = /^(bpm|key|stage):\s*(.+)$/i.exec(line);
    if (kv) {
      const k = kv[1]!.toLowerCase();
      const v = kv[2]!.trim();
      if (k === "bpm") bpm = v;
      else if (k === "key") key = v;
      else if (k === "stage") {
        for (const c of v.split(",").map((x) => x.trim()).filter(Boolean)) castSet.add(c);
      }
      continue;
    }
    const sec = /^\[(.+)\]$/.exec(line);
    if (sec) {
      section = sec[1]!.split(",")[0]!.trim();
      continue;
    }
    // Match `speaker: "lyrics" = ...` (ignore harmonized continuation `+ backing:` to keep clean reading)
    const spoken = /^([a-z0-9_-]+):\s*"([^"]+)"/i.exec(line);
    if (spoken) {
      const speaker = spoken[1]!;
      const text = spoken[2]!;
      castSet.add(speaker);
      lyrics.push({
        section,
        speaker,
        text,
        color: colorFor(speaker),
      });
    }
  }

  const cast = [...castSet].map((id) => ({ id, color: colorFor(id) }));
  return { bpm, key, cast, lyrics };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildHtml(entries: DriveVideoEntry[], folderUrl: string): string {
  const enriched = entries.map((entry) => {
    const info = entry.songFile ? parseSongSummary(resolve("songs", entry.songFile)) : { bpm: "—", key: "—", cast: [], lyrics: [] };
    return { ...entry, ...info };
  });

  const dataJson = JSON.stringify(enriched).replace(/</g, "\\u003c");
  const safeFolderUrl = escapeHtml(folderUrl);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Studio 404 · Moppet Choir Screening Room</title>
<style>
  :root {
    --bg: #0c0b09;
    --panel: #151310;
    --panel2: #1c1915;
    --border: rgba(216,178,108,0.22);
    --amber: #d8b26c;
    --cream: #f5ecdc;
    --muted: #a39887;
    --mint: #2ee6b8;
    --mono: ui-monospace, "JetBrains Mono", Menlo, monospace;
    --sans: system-ui, -apple-system, "Segoe UI", sans-serif;
    --serif: Georgia, "Times New Roman", serif;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: radial-gradient(circle at 18% 0%, #1d1812 0%, var(--bg) 52%);
    color: var(--cream); font-family: var(--sans); min-height: 100vh;
  }
  header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--border);
    background: rgba(12,11,9,0.92); backdrop-filter: blur(8px); position: sticky; top: 0; z-index: 10;
  }
  .brand { display: flex; flex-direction: column; gap: 2px; }
  .eyebrow { font: 700 11px/1 var(--mono); letter-spacing: 0.14em; color: var(--amber); text-transform: uppercase; }
  h1 { margin: 0; font: 700 20px/1.2 var(--serif); letter-spacing: 0.01em; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .btn {
    border: 1px solid var(--border); background: var(--panel2); color: var(--cream);
    padding: 7px 12px; border-radius: 6px; font: 600 12px/1.2 var(--mono);
    text-decoration: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
  }
  .btn:hover { border-color: var(--amber); color: #fff; }
  .btn.active { background: rgba(216,178,108,0.18); border-color: var(--amber); color: var(--amber); }
  main {
    max-width: 1360px; margin: 0 auto; padding: 18px 20px 36px;
    display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 18px;
  }
  @media (max-width: 940px) { main { grid-template-columns: 1fr; } }
  .rail { display: flex; flex-direction: column; gap: 10px; }
  .track {
    text-align: left; width: 100%; border: 1px solid var(--border); background: var(--panel);
    color: var(--cream); border-radius: 10px; padding: 12px 14px; cursor: pointer;
    transition: border-color .15s, transform .15s;
  }
  .track:hover { border-color: rgba(216,178,108,0.55); transform: translateY(-1px); }
  .track.selected { border-color: var(--amber); background: linear-gradient(160deg, #211c15, #151310); }
  .track-tag { font: 700 10px/1 var(--mono); color: var(--amber); letter-spacing: 0.09em; text-transform: uppercase; }
  .track-title { font: 700 17px/1.25 var(--serif); margin: 5px 0 4px; }
  .track-meta { font: 500 11px/1.3 var(--mono); color: var(--muted); }
  .stage-card {
    background: var(--panel); border: 1px solid var(--border); border-radius: 12px; overflow: hidden;
  }
  .player-wrap { position: relative; width: 100%; aspect-ratio: 16 / 9; background: #050504; }
  .player-wrap iframe, .player-wrap video {
    position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #050504;
  }
  .meta-bar {
    padding: 16px 18px; display: flex; flex-wrap: wrap; align-items: flex-start;
    justify-content: space-between; gap: 14px; border-top: 1px solid var(--border);
  }
  .title-block h2 { margin: 4px 0 6px; font: 700 24px/1.15 var(--serif); }
  .desc { margin: 0; color: var(--muted); font-size: 14px; max-width: 68ch; line-height: 1.45; }
  .specs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .pill {
    font: 600 11px/1 var(--mono); padding: 5px 8px; border-radius: 999px;
    border: 1px solid var(--border); background: rgba(255,255,255,0.03); color: var(--cream);
    display: inline-flex; align-items: center; gap: 6px;
  }
  .pill.sync { border-color: rgba(46,230,184,0.38); color: var(--mint); }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
  .sub-grid {
    display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(260px, 0.9fr); gap: 16px; margin-top: 16px;
  }
  @media (max-width: 820px) { .sub-grid { grid-template-columns: 1fr; } }
  .box {
    background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px;
  }
  .box h3 {
    margin: 0 0 10px; font: 700 11px/1 var(--mono); letter-spacing: 0.12em;
    text-transform: uppercase; color: var(--amber);
  }
  .lyrics { max-height: 360px; overflow-y: auto; display: flex; flex-direction: column; gap: 7px; padding-right: 4px; }
  .lyric-row { display: grid; grid-template-columns: 82px minmax(0, 1fr); gap: 8px; font-size: 13.5px; line-height: 1.4; }
  .lyric-sec {
    margin-top: 8px; padding-top: 6px; border-top: 1px dashed rgba(216,178,108,0.16);
    font: 700 10px/1 var(--mono); color: var(--muted); text-transform: uppercase; letter-spacing: 0.1em;
  }
  .speaker { font: 700 11px/1.5 var(--mono); text-transform: uppercase; white-space: nowrap; }
  textarea {
    width: 100%; min-height: 120px; resize: vertical; background: #0e0d0b; color: var(--cream);
    border: 1px solid var(--border); border-radius: 8px; padding: 10px; font: 400 13px/1.45 var(--sans);
  }
  .note-hint { margin-top: 6px; font: 500 11px/1.4 var(--mono); color: var(--muted); }
</style>
</head>
<body>
<header>
  <div class="brand">
    <span class="eyebrow">STUDIO 404 · ZERO-DRIFT SCREENING ROOM</span>
    <h1>The Moppets — Video Releases</h1>
  </div>
  <div class="actions">
    <button id="modeDrive" class="btn active" type="button">Drive Stream</button>
    <button id="modeLocal" class="btn" type="button">Local MP4</button>
    <a class="btn" href="${safeFolderUrl}" target="_blank" rel="noopener">Open Drive Folder</a>
  </div>
</header>
<main>
  <aside class="rail" id="rail"></aside>
  <section>
    <div class="stage-card">
      <div class="player-wrap" id="playerWrap"></div>
      <div class="meta-bar">
        <div class="title-block">
          <div class="eyebrow" id="songEyebrow"></div>
          <h2 id="songTitle"></h2>
          <p class="desc" id="songDesc"></p>
          <div class="specs" id="specPills"></div>
        </div>
        <div class="actions" id="fileActions"></div>
      </div>
    </div>
    <div class="sub-grid">
      <div class="box">
        <h3>Cast &amp; Spoken Lead Sheet</h3>
        <div class="specs" id="castPills" style="margin-bottom:10px"></div>
        <div class="lyrics" id="lyricsBox"></div>
      </div>
      <div class="box">
        <h3>Review &amp; Posting Notes</h3>
        <textarea id="reviewNotes" placeholder="Jot timestamps, YouTube caption tweaks, mix notes, or upload status for this song..."></textarea>
        <div class="note-hint" id="noteStatus">Saved locally in browser storage per track.</div>
      </div>
    </div>
  </section>
</main>
<script>
const TRACKS = ${dataJson};
let activeIdx = 0;
let playMode = location.protocol === "file:" && TRACKS.some((t) => !t.driveFileId) ? "local" : "drive";

const rail = document.getElementById("rail");
const playerWrap = document.getElementById("playerWrap");
const songEyebrow = document.getElementById("songEyebrow");
const songTitle = document.getElementById("songTitle");
const songDesc = document.getElementById("songDesc");
const specPills = document.getElementById("specPills");
const castPills = document.getElementById("castPills");
const lyricsBox = document.getElementById("lyricsBox");
const fileActions = document.getElementById("fileActions");
const reviewNotes = document.getElementById("reviewNotes");
const noteStatus = document.getElementById("noteStatus");
const modeDrive = document.getElementById("modeDrive");
const modeLocal = document.getElementById("modeLocal");

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function render() {
  modeDrive.classList.toggle("active", playMode === "drive");
  modeLocal.classList.toggle("active", playMode === "local");
  const t = TRACKS[activeIdx];
  rail.innerHTML = "";
  TRACKS.forEach((item, i) => {
    const b = el("button", "track" + (i === activeIdx ? " selected" : ""));
    b.type = "button";
    b.append(
      el("div", "track-tag", item.eyebrow),
      el("div", "track-title", item.title),
      el("div", "track-meta", [item.resolution, item.fps, item.durationLabel].filter(Boolean).join(" · ")),
    );
    b.onclick = () => { activeIdx = i; render(); };
    rail.appendChild(b);
  });

  songEyebrow.textContent = t.eyebrow;
  songTitle.textContent = t.title;
  songDesc.textContent = t.description;

  specPills.innerHTML = "";
  specPills.append(
    el("span", "pill sync", "A/V Sync Locked · " + t.fps),
    el("span", "pill", t.resolution + " · " + t.codec),
  );
  if (t.key && t.key !== "—") specPills.appendChild(el("span", "pill", "Key " + t.key + " · " + t.bpm + " BPM"));

  playerWrap.innerHTML = "";
  if (playMode === "drive" && t.driveFileId) {
    const fr = document.createElement("iframe");
    fr.src = "https://drive.google.com/file/d/" + encodeURIComponent(t.driveFileId) + "/preview";
    fr.allow = "autoplay; fullscreen";
    fr.allowFullscreen = true;
    playerWrap.appendChild(fr);
  } else {
    const vid = document.createElement("video");
    vid.src = t.localFile;
    vid.controls = true;
    vid.playsInline = true;
    playerWrap.appendChild(vid);
  }

  fileActions.innerHTML = "";
  if (t.driveUrl) {
    const viewA = el("a", "btn", "Open in Drive");
    viewA.href = t.driveUrl;
    viewA.target = "_blank";
    viewA.rel = "noopener";
    fileActions.appendChild(viewA);
  }
  if (t.driveFileId) {
    const dlA = el("a", "btn", "Download MP4");
    dlA.href = "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(t.driveFileId);
    dlA.target = "_blank";
    dlA.rel = "noopener";
    fileActions.appendChild(dlA);
  }

  castPills.innerHTML = "";
  (t.cast || []).forEach((c) => {
    const p = el("span", "pill");
    const d = el("span", "dot");
    d.style.background = c.color;
    p.append(d, document.createTextNode(c.id));
    castPills.appendChild(p);
  });

  lyricsBox.innerHTML = "";
  let prevSec = "";
  if (!(t.lyrics && t.lyrics.length)) {
    lyricsBox.appendChild(el("div", "note-hint", "Rendered ensemble video ready for screening & upload."));
  } else {
    t.lyrics.forEach((line) => {
      if (line.section !== prevSec) {
        prevSec = line.section;
        lyricsBox.appendChild(el("div", "lyric-sec", line.section));
      }
      const row = el("div", "lyric-row");
      const sp = el("span", "speaker", line.speaker);
      sp.style.color = line.color;
      row.append(sp, el("span", "", line.text));
      lyricsBox.appendChild(row);
    });
  }

  const key = "studio404-note-" + t.id;
  reviewNotes.value = localStorage.getItem(key) || "";
  reviewNotes.oninput = () => {
    localStorage.setItem(key, reviewNotes.value);
    noteStatus.textContent = "Saved locally at " + new Date().toLocaleTimeString();
  };
}

modeDrive.onclick = () => { playMode = "drive"; render(); };
modeLocal.onclick = () => { playMode = "local"; render(); };
render();
</script>
</body>
</html>`;
}

function main() {
  const args = process.argv.slice(2);
  let manifestPath = resolve("out/export/drive-manifest.json");
  let outPath = resolve("out/export/moppet-choir-app.html");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--manifest" && args[i + 1]) manifestPath = resolve(args[++i]!);
    else if (args[i] === "--out" && args[i + 1]) outPath = resolve(args[++i]!);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    folderUrl: string;
    videos: DriveVideoEntry[];
  };
  mkdirSync(resolve(outPath, ".."), { recursive: true });
  const html = buildHtml(manifest.videos, manifest.folderUrl);
  writeFileSync(outPath, html, "utf8");
  console.log(`Built self-contained Drive screening app -> ${outPath} (${Buffer.byteLength(html)} bytes)`);
}

main();
