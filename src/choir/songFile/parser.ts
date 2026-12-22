import type { KeyName, RoundLyrics, ScaleMode } from "../musicTypes.ts";
import type { Line, Rest, Section, SkitLine, Song } from "../songTypes.ts";
import { num, parseChords, parseNotes, parsePhrase, parseStageDirectives, stripComment } from "./helpers.ts";
import { SONG_STYLES, SongFileError, type SongFile, type SongStyleName } from "./types.ts";

interface ParseState {
  meta: Map<string, string>;
  tunes: Map<string, { degrees: number[]; rhythm: number[]; chords?: [number, number][] }>;
  figures: NonNullable<Song["figures"]>;
  named: Map<string, Section>;
  sections: Section[];
  scenes: SkitLine[][];
  sets: RoundLyrics[];
  section: Section | null;
  lastLine: Line | null;
  set: { id: string; title: string; lines: string[]; last: string } | null;
}

function handleHeaderBracket(inner: string, kind: string, st: ParseState): void {
  const [name, ...flags] = inner.split(",").map((s) => s.trim());
  if (kind === "skit") { st.scenes.push([]); return; }
  if (kind === "round") {
    const m = /^words\s+(\S+)$/.exec(name!);
    if (!m) throw new Error("expected [words <id>]");
    st.sets.push((st.set = { id: m[1]!, title: "", lines: [], last: "" }));
    return;
  }
  const repeat = /^repeat\s+(.+)$/.exec(name!);
  if (repeat) {
    const s = st.named.get(repeat[1]!);
    if (!s) throw new Error(`no section [${repeat[1]}] before this`);
    st.sections.push(s);
    st.section = null;
    return;
  }
  st.section = { name, lines: [], ...(flags.includes("choir") ? { choir: true } : {}) };
  st.named.set(name!, st.section);
  st.sections.push(st.section);
  st.lastLine = null;
}

function handleSongLine(t: string, st: ParseState): void {
  const fig = /^figure (\w+) = (.+)$/.exec(t);
  if (fig) { st.figures[fig[1]!] = parseNotes(fig[2]!); return; }
  const tune = /^tune\s+(\S+)\s*=\s*(.*)$/.exec(t);
  if (tune) {
    const [n, c] = tune[2]!.split("|");
    st.tunes.set(tune[1]!, { ...parseNotes(n!), ...(c !== undefined ? { chords: parseChords(c) } : {}) });
    return;
  }
  if (!st.section) throw new Error("a line before any [section]");
  const turn = /^turnaround (.+)$/.exec(t);
  if (turn) {
    const ch = parseChords(turn[1]!);
    st.section.lines.push({ rest: ch.reduce((n, c) => n + c[1], 0), chords: ch });
    return;
  }
  const rest = /^rest\s+(\S+)$/.exec(t);
  if (rest) { st.section.lines.push({ rest: num(rest[1]!) } satisfies Rest); st.lastLine = null; return; }
  const ans = /^\+\s*([a-z]+)?\s*(?:@(\S+))?\s*:\s*(.*)$/.exec(t);
  if (ans) {
    if (!st.lastLine) throw new Error("an answer (+) needs a line above it");
    const { chords: _c, ...p } = parsePhrase(ans[3]!, st.tunes);
    (st.lastLine.with ??= []).push({ ...p, ...(ans[1] ? { who: ans[1] } : {}), ...(ans[2] !== undefined ? { offset: num(ans[2]) } : {}) });
    return;
  }
  const sung = /^(?:([a-z]+):\s*)?(".*)$/.exec(t);
  if (!sung) throw new Error(`expected [who:] "words" = notes | chords`);
  const p = parsePhrase(sung[2]!, st.tunes);
  if (!p.chords) throw new Error("a line needs its chords (| I 4, …)");
  st.lastLine = { ...p, chords: p.chords, ...(sung[1] ? { who: sung[1] } : {}) };
  st.section.lines.push(st.lastLine);
}

function handleLine(raw: string, st: ParseState): void {
  const t = stripComment(raw).trim();
  if (!t) return;
  const kind = st.meta.get("kind") ?? "song";
  const head = /^\[(.+)\]$/.exec(t);
  if (head) return handleHeaderBracket(head[1]!, kind, st);
  const kv = /^([a-z]+):\s*(.*)$/.exec(t);
  if (kv && !st.section && !st.scenes.length && !st.set) { st.meta.set(kv[1]!, kv[2]!); return; }
  if (kind === "round") {
    if (!st.set) throw new Error("a line before any [words <id>]");
    const f = /^(title|last):\s*"(.*)"$/.exec(t);
    if (f) st.set[f[1] as "title" | "last"] = f[2]!;
    else {
      const q = /^"(.*)"$/.exec(t);
      if (!q) throw new Error(`expected "a line of words"`);
      st.set.lines.push(q[1]!);
    }
    return;
  }
  if (kind === "skit") {
    if (!st.scenes.length) throw new Error("a line before any [scene]");
    const m = /^([a-z]+):\s*"([^"]*)"(.*)$/.exec(t);
    if (!m) throw new Error(`expected who: "line"`);
    const l: SkitLine = { who: m[1]!, say: m[2]! };
    parseStageDirectives(m[3]!, l);
    st.scenes[st.scenes.length - 1]!.push(l);
    return;
  }
  handleSongLine(t, st);
}

function buildSongMeta(st: ParseState, file: string, need: (k: string) => string, id: string, rawLang?: string): SongFile {
  const styleName = st.meta.get("style") as SongStyleName | undefined;
  if (styleName && !(styleName in SONG_STYLES)) throw new SongFileError(file, 1, `unknown style "${styleName}"`);
  const preset = styleName ? SONG_STYLES[styleName] : undefined;
  const lead = need("lead");
  const [key, mode] = need("key").split(/\s+/);
  const rawBeat = st.meta.get("beat");
  const bm = rawBeat ? /^(.*?)\s*\(swing\s+([\d.]+)\)$/.exec(rawBeat) : null;
  const beat = rawBeat ? { text: bm ? bm[1]! : rawBeat, swing: bm ? num(bm[2]!) : 0 } : preset?.beat ? { ...preset.beat } : undefined;
  const fin = /^"([^"]*)"\s+(?:on\s+(-?\d+)|=\s*(.+))$/.exec(st.meta.get("finale") ?? "");
  if (!fin && st.meta.get("arrangement") !== "introduction") throw new SongFileError(file, 1, `finale: "Word" on <degree>`);
  const finaleNotes = fin?.[3] ? parseNotes(fin[3]) : undefined;
  const meter = st.meta.get("meter");
  if (meter !== undefined && !/^(?:[1-9]|[1-9]\d)\/(1|2|4|8|16|32)$/.test(meter))
    throw new SongFileError(file, 1, "Invalid meter; use a time signature such as 3/4 or 6/8");
  const seats: [string, number][] = st.meta.has("backing")
    ? st.meta.get("backing")!.split(",").map((s) => s.trim()).filter(Boolean).map((s) => { const [who, off] = s.split(/\s+/); return [who!, num((off ?? "0").replace(/^\+/, ""))]; })
    : preset?.seats ? preset.seats.map(([w, o]) => [w, o]) : [];
  const bass = st.meta.has("bass") ? st.meta.get("bass")! : preset?.bass;
  const stage = st.meta.has("stage")
    ? st.meta.get("stage")!.split(",").map((x) => x.trim()).filter(Boolean)
    : preset?.stage === "lead" ? [lead] : preset?.stage ? [...preset.stage] : undefined;
  const breath = st.meta.has("breath") ? num(need("breath")) : preset?.breath;
  if (rawLang && !["en", "tr", "fi"].includes(rawLang)) throw new SongFileError(file, 1, `unknown song lang "${rawLang}" (use en, tr, or fi)`);
  const rawWorld = st.meta.get("world")?.trim();
  const song: Song = {
    ...(meter ? { meter } : {}), ...(rawLang ? { lang: rawLang as "en" | "tr" | "fi" } : {}), lead,
    title: need("title"), description: st.meta.get("about") ?? "", ...(rawWorld ? { world: rawWorld } : {}), key: key as KeyName,
    ...(mode ? { mode: mode as ScaleMode } : {}), bpm: num(need("bpm")), sections: st.sections, seats,
    ...(bass ? { bass } : {}), ...(stage ? { stage } : {}), ...(beat ? { beat } : {}),
    ...(fin ? { finale: { word: fin[1]!, degree: finaleNotes?.degrees.at(-1) ?? num(fin[2]!), ...(finaleNotes ? { notes: finaleNotes } : {}) } } : {}),
    ...(st.meta.get("arrangement") === "introduction" ? { arrangement: "introduction" } : {}),
    ...(st.meta.get("intro") === "none" ? { noIntro: true } : {}),
    ...(breath !== undefined ? { breath } : {}),
    ...(st.meta.has("tracks") ? { trackOrder: need("tracks").split(/\s+/) } : {}),
    ...(st.meta.has("registers") ? { registers: Object.fromEntries(need("registers").split(",").map((v) => { const [k, sh] = v.trim().split(/\s+/); return [k!, num(sh!)]; })) } : {}),
    ...(st.meta.has("double") ? { double: (() => { const [dId, dSt, sh] = need("double").split(/\s+/); return { id: dId!, steps: num(dSt!), shift: num(sh!) }; })() } : {}),
    ...(Object.keys(st.figures).length ? { figures: st.figures } : {}),
  };
  return { kind: "song", id, tab: st.meta.get("tab") ?? song.title, ...(styleName ? { style: styleName } : {}), song };
}

export function parseSongFile(text: string, file = "song"): SongFile {
  const st: ParseState = { meta: new Map(), tunes: new Map(), figures: {}, named: new Map(), sections: [], scenes: [], sets: [], section: null, lastLine: null, set: null };
  text.split("\n").forEach((raw, i) => {
    try { handleLine(raw, st); }
    catch (e) { throw e instanceof SongFileError ? e : new SongFileError(file, i + 1, e instanceof Error ? e.message : String(e)); }
  });
  const need = (k: string) => { const v = st.meta.get(k); if (v === undefined) throw new SongFileError(file, 1, `missing "${k}:"`); return v; };
  const id = st.meta.get("id") ?? file.replace(/^.*\//, "").replace(/\.song$/, "");
  const kind = st.meta.get("kind") ?? "song";
  const rawLang = st.meta.get("lang")?.trim().toLowerCase();
  const rawWorld = st.meta.get("world")?.trim();
  if (kind === "skit") {
    if (rawLang && !["en", "tr", "fi", "ipa"].includes(rawLang)) throw new SongFileError(file, 1, `unknown skit lang "${rawLang}" (use en, tr, fi, or ipa)`);
    return { kind, id, skit: { id, title: need("title"), description: st.meta.get("about") ?? "", ...(rawWorld ? { world: rawWorld } : {}), ...(rawLang ? { lang: rawLang as "en" | "tr" | "fi" | "ipa" } : {}), scenes: st.scenes } };
  }
  if (kind === "round") return { kind, id, sets: st.sets };
  return buildSongMeta(st, file, need, id, rawLang);
}
