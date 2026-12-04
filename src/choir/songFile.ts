/**
 * Lead-sheet format for Moppet songs, skits and rounds (`songs/*.song`), with shared Studio 404
 * `style:` presets (`solo`, `chamber`, `pocket`, `cue-band`, `spare-parts`) so individual songs
 * inherit ensemble, bass, backing, beat, and breath defaults instead of repeating boilerplate.
 */
import type { GestureName } from "./gestures.ts";
import type { CinemaShotPreset, KeyName, RoundLyrics, ScaleMode, StageActionKind, StageMoveTarget } from "./musicTypes.ts";
import type { Line, Rest, Section, Skit, SkitLine, Song, Sung } from "./songTypes.ts";

export type SongFile =
  | { kind: "song"; id: string; tab: string; style?: SongStyleName; song: Song }
  | { kind: "skit"; id: string; skit: Skit }
  | { kind: "round"; id: string; sets: RoundLyrics[] };

export type SongStyleName = "solo" | "chamber" | "pocket" | "cue-band" | "spare-parts";

export interface SongStylePreset {
  readonly bass?: string;
  readonly breath?: number;
  readonly beat?: { text: string; swing: number };
  readonly seats?: readonly [string, number][];
  readonly stage?: readonly string[] | "lead";
}

export const SONG_STYLES: Readonly<Record<SongStyleName, SongStylePreset>> = {
  solo: { bass: "none", seats: [], stage: "lead" },
  chamber: { bass: "none", seats: [] },
  "spare-parts": { bass: "none", breath: 0.4 },
  "cue-band": {
    bass: "none",
    seats: [],
    stage: ["cue", "neon", "tabby", "gruff", "clank", "watt", "chip", "zap"],
    beat: { text: "B . t . | Pf . t K | B . t . | Pf . t .", swing: 0.12 },
  },
  pocket: {
    seats: [["neon", 0], ["watt", 2], ["tabby", 4], ["gruff", 2]],
    stage: ["tabby", "neon", "watt", "cue", "gruff", "clank"],
    beat: { text: "B . t K | . t B . | t B . K | . B t .", swing: 0.05 },
  },
};

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
const MOVE_TARGETS = new Set<StageMoveTarget>(["left", "right", "center", "wide-left", "wide-right", "forward", "back"]);
const CAM_PRESETS = new Set<CinemaShotPreset>(["wide", "two-shot", "closeup", "reaction", "low-angle"]);

export const sheetWords = (w: string) => w.replace(/"([^"]*)"/g, "“$1”").replace(/"/g, "”");

function stripComment(raw: string): string {
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '"') quoted = !quoted;
    else if (raw[i] === "#" && !quoted && (i === 0 || /\s/.test(raw[i - 1]!))) return raw.slice(0, i);
  }
  return raw;
}

export class SongFileError extends Error {
  constructor(readonly file: string, readonly line: number, message: string) {
    super(`${file}:${line}: ${message}`);
  }
}

const num = (s: string) => {
  const n = Number(s.startsWith(".") ? `0${s}` : s.startsWith("-.") ? `-0${s.slice(1)}` : s);
  if (!Number.isFinite(n)) throw new Error(`"${s}" is not a number`);
  return n;
};

function parseNotes(text: string): { degrees: number[]; rhythm: number[] } {
  const degrees: number[] = [], rhythm: number[] = [];
  for (const tok of text.trim().split(/\s+/).filter(Boolean)) {
    const [d, b] = tok.split("/");
    degrees.push(num(d!));
    rhythm.push(b === undefined ? 1 : num(b));
  }
  if (!degrees.length) throw new Error("no notes");
  return { degrees, rhythm };
}

const parseChords = (text: string): [number, number][] =>
  text.split(",").map((c) => {
    const [r, b] = c.trim().split(/\s+/);
    const deg = ROMAN.indexOf((r ?? "").toUpperCase());
    if (deg < 0) throw new Error(`"${r}" is not a chord (I to VII)`);
    return [deg, num(b!)];
  });

function parseStageDirectives(
  rest: string,
  target: Pick<Sung, "do" | "react" | "take" | "moves" | "cam" | "camFocus">,
): void {
  for (const part of rest.split(";").map((p) => p.trim()).filter(Boolean)) {
    const [k, v, extra] = part.split(/\s+/);
    if (k === "do" || k === "react") target[k] = v as GestureName;
    else if (k === "take" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v ?? "")) target.take = v;
    else if (k === "move" && v && MOVE_TARGETS.has(v as StageMoveTarget))
      (target.moves ??= []).push({ action: "move", target: v as StageMoveTarget, ...(extra ? { beats: num(extra) } : {}) });
    else if (k === "jump" || k === "spin" || k === "dance" || k === "celebrate" || k === "stall")
      (target.moves ??= []).push({ action: k, ...(v ? { beats: num(v) } : {}) });
    else if (k === "cam" && v && CAM_PRESETS.has(v as CinemaShotPreset)) {
      target.cam = v as CinemaShotPreset;
      if (extra) {
        const ids = extra.split("+");
        if (!ids.every((id) => /^[a-z][a-z0-9-]*$/.test(id)) || ids.length !== (v === "two-shot" ? 2 : 1) || v === "wide" || new Set(ids).size !== ids.length || part.split(/\s+/).length !== 3)
          throw new Error(`invalid camera subjects in "${part}"`);
        target.camFocus = ids;
      }
    } else throw new Error(`unknown "${part}"`);
  }
}

function parsePhrase(text: string, tunes: Map<string, { degrees: number[]; rhythm: number[]; chords?: [number, number][] }>) {
  const m = /^"([^"]*)"\s*=\s*([^;]*)(.*)$/.exec(text.trim());
  if (!m) throw new Error(`expected "words" = notes`);
  const [, words, music, rest] = m;
  const out: Sung & { chords?: [number, number][] } = { words: words!, degrees: [], rhythm: [] };
  const tune = tunes.get(music!.trim());
  if (tune) Object.assign(out, structuredClone(tune));
  else {
    const [n, c] = music!.split("|");
    Object.assign(out, parseNotes(n!));
    if (c !== undefined) out.chords = parseChords(c);
  }
  parseStageDirectives(rest!, out);
  return out;
}

export function parseSongFile(text: string, file = "song"): SongFile {
  const meta = new Map<string, string>();
  const tunes = new Map<string, { degrees: number[]; rhythm: number[]; chords?: [number, number][] }>();
  const figures: NonNullable<Song["figures"]> = {};
  const named = new Map<string, Section>();
  const sections: Section[] = [];
  const scenes: SkitLine[][] = [];
  const sets: RoundLyrics[] = [];
  let section: Section | null = null;
  let lastLine: Line | null = null;
  let set: { id: string; title: string; lines: string[]; last: string } | null = null;

  text.split("\n").forEach((raw, i) => {
    try {
      const t = stripComment(raw).trim();
      if (!t) return;
      const kind = meta.get("kind") ?? "song";
      const head = /^\[(.+)\]$/.exec(t);
      if (head) {
        const [name, ...flags] = head[1]!.split(",").map((s) => s.trim());
        if (kind === "skit") { scenes.push([]); return; }
        if (kind === "round") {
          const m = /^words\s+(\S+)$/.exec(name!);
          if (!m) throw new Error("expected [words <id>]");
          sets.push((set = { id: m[1]!, title: "", lines: [], last: "" }));
          return;
        }
        const repeat = /^repeat\s+(.+)$/.exec(name!);
        if (repeat) {
          const s = named.get(repeat[1]!);
          if (!s) throw new Error(`no section [${repeat[1]}] before this`);
          sections.push(s);
          section = null;
          return;
        }
        section = { name, lines: [], ...(flags.includes("choir") ? { choir: true } : {}) };
        named.set(name!, section);
        sections.push(section);
        lastLine = null;
        return;
      }
      const kv = /^([a-z]+):\s*(.*)$/.exec(t);
      if (kv && !section && !scenes.length && !set) { meta.set(kv[1]!, kv[2]!); return; }
      if (kind === "round") {
        if (!set) throw new Error("a line before any [words <id>]");
        const f = /^(title|last):\s*"(.*)"$/.exec(t);
        if (f) set[f[1] as "title" | "last"] = f[2]!;
        else {
          const q = /^"(.*)"$/.exec(t);
          if (!q) throw new Error(`expected "a line of words"`);
          set.lines.push(q[1]!);
        }
        return;
      }
      if (kind === "skit") {
        if (!scenes.length) throw new Error("a line before any [scene]");
        const m = /^([a-z]+):\s*"([^"]*)"(.*)$/.exec(t);
        if (!m) throw new Error(`expected who: "line"`);
        const l: SkitLine = { who: m[1]!, say: m[2]! };
        parseStageDirectives(m[3]!, l);
        scenes[scenes.length - 1]!.push(l);
        return;
      }
      const fig = /^figure (\w+) = (.+)$/.exec(t);
      if (fig) { figures[fig[1]!] = parseNotes(fig[2]!); return; }
      const tune = /^tune\s+(\S+)\s*=\s*(.*)$/.exec(t);
      if (tune) {
        const [n, c] = tune[2]!.split("|");
        tunes.set(tune[1]!, { ...parseNotes(n!), ...(c !== undefined ? { chords: parseChords(c) } : {}) });
        return;
      }
      if (!section) throw new Error("a line before any [section]");
      const turn = /^turnaround (.+)$/.exec(t);
      if (turn) {
        const ch = parseChords(turn[1]!);
        section.lines.push({ rest: ch.reduce((n, c) => n + c[1], 0), chords: ch });
        return;
      }
      const rest = /^rest\s+(\S+)$/.exec(t);
      if (rest) { section.lines.push({ rest: num(rest[1]!) } satisfies Rest); lastLine = null; return; }
      const ans = /^\+\s*([a-z]+)?\s*(?:@(\S+))?\s*:\s*(.*)$/.exec(t);
      if (ans) {
        if (!lastLine) throw new Error("an answer (+) needs a line above it");
        const { chords: _c, ...p } = parsePhrase(ans[3]!, tunes);
        (lastLine.with ??= []).push({ ...p, ...(ans[1] ? { who: ans[1] } : {}), ...(ans[2] !== undefined ? { offset: num(ans[2]) } : {}) });
        return;
      }
      const sung = /^(?:([a-z]+):\s*)?(".*)$/.exec(t);
      if (!sung) throw new Error(`expected [who:] "words" = notes | chords`);
      const p = parsePhrase(sung[2]!, tunes);
      if (!p.chords) throw new Error("a line needs its chords (| I 4, …)");
      lastLine = { ...p, chords: p.chords, ...(sung[1] ? { who: sung[1] } : {}) };
      section.lines.push(lastLine);
    } catch (e) {
      throw e instanceof SongFileError ? e : new SongFileError(file, i + 1, e instanceof Error ? e.message : String(e));
    }
  });

  const need = (k: string) => {
    const v = meta.get(k);
    if (v === undefined) throw new SongFileError(file, 1, `missing "${k}:"`);
    return v;
  };
  const fallbackId = file.replace(/^.*\//, "").replace(/\.song$/, "");
  const id = meta.get("id") ?? fallbackId;
  const kind = meta.get("kind") ?? "song";
  const rawLang = meta.get("lang")?.trim().toLowerCase();
  if (kind === "skit") {
    if (rawLang && !["en", "tr", "fi", "ipa"].includes(rawLang)) {
      throw new SongFileError(file, 1, `unknown skit lang "${rawLang}" (use en, tr, fi, or ipa)`);
    }
    return {
      kind,
      id,
      skit: {
        id,
        title: need("title"),
        description: meta.get("about") ?? "",
        ...(rawLang ? { lang: rawLang as "en" | "tr" | "fi" | "ipa" } : {}),
        scenes,
      },
    };
  }
  if (kind === "round") return { kind, id, sets };

  const styleName = meta.get("style") as SongStyleName | undefined;
  if (styleName && !(styleName in SONG_STYLES)) throw new SongFileError(file, 1, `unknown style "${styleName}"`);
  const preset = styleName ? SONG_STYLES[styleName] : undefined;

  const lead = need("lead");
  const [key, mode] = need("key").split(/\s+/);
  const rawBeat = meta.get("beat");
  const bm = rawBeat ? /^(.*?)\s*\(swing\s+([\d.]+)\)$/.exec(rawBeat) : null;
  const beat = rawBeat
    ? { text: bm ? bm[1]! : rawBeat, swing: bm ? num(bm[2]!) : 0 }
    : preset?.beat
      ? { ...preset.beat }
      : undefined;

  const fin = /^"([^"]*)"\s+(?:on\s+(-?\d+)|=\s*(.+))$/.exec(meta.get("finale") ?? "");
  if (!fin && meta.get("arrangement") !== "introduction") throw new SongFileError(file, 1, `finale: "Word" on <degree>`);
  const finaleNotes = fin?.[3] ? parseNotes(fin[3]) : undefined;
  const meter = meta.get("meter");
  if (meter !== undefined && !/^(?:[1-9]|[1-9]\d)\/(1|2|4|8|16|32)$/.test(meter))
    throw new SongFileError(file, 1, "Invalid meter; use a time signature such as 3/4 or 6/8");

  const seats: [string, number][] = meta.has("backing")
    ? meta.get("backing")!.split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
        const [who, off] = s.split(/\s+/);
        return [who!, num((off ?? "0").replace(/^\+/, ""))];
      })
    : preset?.seats
      ? preset.seats.map(([w, o]) => [w, o])
      : [];

  const bass = meta.has("bass") ? meta.get("bass")! : preset?.bass;
  const stage = meta.has("stage")
    ? meta.get("stage")!.split(",").map((x) => x.trim()).filter(Boolean)
    : preset?.stage === "lead"
      ? [lead]
      : preset?.stage
        ? [...preset.stage]
        : undefined;
  const breath = meta.has("breath") ? num(need("breath")) : preset?.breath;

  if (rawLang && !["en", "tr", "fi"].includes(rawLang)) {
    throw new SongFileError(file, 1, `unknown song lang "${rawLang}" (use en, tr, or fi)`);
  }
  const song: Song = {
    ...(meter ? { meter } : {}),
    ...(rawLang ? { lang: rawLang as "en" | "tr" | "fi" } : {}),
    lead,
    title: need("title"),
    description: meta.get("about") ?? "",
    key: key as KeyName,
    ...(mode ? { mode: mode as ScaleMode } : {}),
    bpm: num(need("bpm")),
    sections,
    seats,
    ...(bass ? { bass } : {}),
    ...(stage ? { stage } : {}),
    ...(beat ? { beat } : {}),
    ...(fin ? { finale: { word: fin[1]!, degree: finaleNotes?.degrees.at(-1) ?? num(fin[2]!), ...(finaleNotes ? { notes: finaleNotes } : {}) } } : {}),
    ...(meta.get("arrangement") === "introduction" ? { arrangement: "introduction" } : {}),
    ...(meta.get("intro") === "none" ? { noIntro: true } : {}),
    ...(breath !== undefined ? { breath } : {}),
    ...(meta.has("tracks") ? { trackOrder: need("tracks").split(/\s+/) } : {}),
    ...(meta.has("registers") ? { registers: Object.fromEntries(need("registers").split(",").map((v) => { const [k, sh] = v.trim().split(/\s+/); return [k!, num(sh!)]; })) } : {}),
    ...(meta.has("double") ? { double: (() => { const [dId, st, sh] = need("double").split(/\s+/); return { id: dId!, steps: num(st!), shift: num(sh!) }; })() } : {}),
    ...(Object.keys(figures).length ? { figures } : {}),
  };
  return { kind: "song", id, tab: meta.get("tab") ?? song.title, ...(styleName ? { style: styleName } : {}), song };
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace(/^0\./, ".").replace(/^-0\./, "-."));
const fmtNotes = (s: { degrees: number[]; rhythm: number[] }) => s.degrees.map((d, i) => (s.rhythm[i] === 1 ? fmt(d) : `${fmt(d)}/${fmt(s.rhythm[i]!)}`)).join(" ");
const fmtChords = (c: [number, number][]) => c.map(([d, b]) => `${ROMAN[d]} ${fmt(b)}`).join(", ");
const fmtGestures = (s: Pick<Sung, "take" | "do" | "react" | "moves" | "cam" | "camFocus">) =>
  `${s.take ? ` ; take ${s.take}` : ""}${s.do ? ` ; do ${s.do}` : ""}${s.react ? ` ; react ${s.react}` : ""}${(s.moves ?? []).map((m) => ` ; ${m.action}${m.target ? ` ${m.target}` : ""}${m.beats !== undefined ? ` ${fmt(m.beats)}` : ""}`).join("")}${s.cam ? ` ; cam ${s.cam}${s.camFocus ? ` ${s.camFocus.join("+")}` : ""}` : ""}`;

export function printSongFile(f: SongFile): string {
  if (f.kind === "skit")
    return [`kind: skit`, `id: ${f.id}`, `title: ${f.skit.title}`, `about: ${f.skit.description}`, ...(f.skit.lang ? [`lang: ${f.skit.lang}`] : []), ...f.skit.scenes.flatMap((sc, i) => ["", `[scene ${i + 1}]`, ...sc.map((l) => `${l.who}: "${l.say}"${fmtGestures(l)}`)])].join("\n") + "\n";
  if (f.kind === "round")
    return [`kind: round`, `id: ${f.id}`, ...f.sets.flatMap((s) => ["", `[words ${s.id}]`, `title: "${s.title}"`, ...s.lines.map((l) => `"${l}"`), `last: "${s.last}"`])].join("\n") + "\n";

  const s = f.song;
  const preset = f.style ? SONG_STYLES[f.style] : undefined;
  const sameSeats = preset?.seats && JSON.stringify(s.seats) === JSON.stringify(preset.seats);
  const expectedStage = preset?.stage === "lead" ? [s.lead] : preset?.stage;
  const sameStage = expectedStage && s.stage && JSON.stringify(s.stage) === JSON.stringify(expectedStage);
  const sameBeat = preset?.beat && s.beat && s.beat.text === preset.beat.text && s.beat.swing === preset.beat.swing;

  const out = [
    `title: ${s.title}`,
    `id: ${f.id}`,
    ...(f.tab !== s.title ? [`tab: ${f.tab}`] : []),
    ...(s.description ? [`about: ${s.description}`] : []),
    ...(f.style ? [`style: ${f.style}`] : []),
    `lead: ${s.lead}`,
    `key: ${s.key}${s.mode ? ` ${s.mode}` : ""}`,
    `bpm: ${fmt(s.bpm)}`,
    ...(s.lang ? [`lang: ${s.lang}`] : []),
    ...(s.meter ? [`meter: ${s.meter}`] : []),
    ...(s.beat && !sameBeat ? [`beat: ${s.beat.text} (swing ${fmt(s.beat.swing)})`] : []),
    ...(!sameSeats ? [`backing: ${s.seats.map(([w, o]) => `${w} +${fmt(o)}`).join(", ")}`] : []),
    ...(s.bass && s.bass !== preset?.bass ? [`bass: ${s.bass}`] : []),
    ...(s.stage && !sameStage ? [`stage: ${s.stage.join(", ")}`] : []),
    ...(s.arrangement ? [`arrangement: ${s.arrangement}`] : []),
    ...(s.noIntro ? [`intro: none`] : []),
    ...(s.breath !== undefined && s.breath !== preset?.breath ? [`breath: ${fmt(s.breath)}`] : []),
    ...(s.trackOrder ? [`tracks: ${s.trackOrder.join(" ")}`] : []),
    ...(s.registers ? [`registers: ${Object.entries(s.registers).map(([k, sh]) => `${k} ${sh}`).join(", ")}`] : []),
    ...(s.double ? [`double: ${s.double.id} ${s.double.steps} ${s.double.shift}`] : []),
    ...Object.entries(s.figures ?? {}).map(([k, fig]) => `figure ${k} = ${fmtNotes(fig)}`),
    ...(s.finale ? [`finale: "${s.finale.word}" ${s.finale.notes ? `= ${fmtNotes(s.finale.notes)}` : `on ${fmt(s.finale.degree)}`}`] : []),
  ];

  const key = (l: { degrees: number[]; rhythm: number[]; chords?: [number, number][] }) => `${fmtNotes(l)} | ${l.chords ? fmtChords(l.chords) : ""}`;
  const uses = new Map<string, number>();
  for (const sec of new Set(s.sections)) for (const l of sec.lines) if (!("rest" in l)) uses.set(key(l), (uses.get(key(l)) ?? 0) + 1);
  const tuneName = new Map<string, string>();
  for (const [k, n] of uses) if (n >= 3) tuneName.set(k, String.fromCharCode(97 + tuneName.size));
  if (tuneName.size) out.push("", ...[...tuneName].map(([k, name]) => `tune ${name} = ${k.replace(/ \| $/, "")}`));
  const music = (l: Line) => tuneName.get(key(l)) ?? `${fmtNotes(l)} | ${fmtChords(l.chords)}`;

  const names = new Map<Section, string>();
  let verse = 0;
  for (const sec of s.sections) {
    out.push("");
    const seen = names.get(sec);
    if (seen) { out.push(`[repeat ${seen}]`); continue; }
    const repeated = s.sections.filter((x) => x === sec).length > 1;
    const name = sec.name ?? (repeated ? (names.size && [...names.values()].includes("chorus") ? `chorus ${names.size}` : "chorus") : `verse ${++verse}`);
    names.set(sec, name);
    out.push(`[${name}${sec.choir ? ", choir" : ""}]`);
    for (const l of sec.lines) {
      if ("rest" in l) { out.push(l.chords ? `turnaround ${fmtChords(l.chords)}` : `rest ${fmt(l.rest)}`); continue; }
      out.push(`${l.who ? `${l.who}: ` : ""}"${l.words}" = ${music(l)}${fmtGestures(l)}`);
      for (const w of l.with ?? []) out.push(`  + ${w.who ?? ""}${w.offset !== undefined ? ` @${fmt(w.offset)}` : ""}: "${w.words}" = ${fmtNotes(w)}${fmtGestures(w)}`);
    }
  }
  return out.join("\n") + "\n";
}
