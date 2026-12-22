import type { Line, Section, Sung } from "../songTypes.ts";
import { ROMAN, SONG_STYLES, type SongFile } from "./types.ts";

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace(/^0\./, ".").replace(/^-0\./, "-."));
const fmtNotes = (s: { degrees: number[]; rhythm: number[] }) => s.degrees.map((d, i) => (s.rhythm[i] === 1 ? fmt(d) : `${fmt(d)}/${fmt(s.rhythm[i]!)}`)).join(" ");
const fmtChords = (c: [number, number][]) => c.map(([d, b]) => `${ROMAN[d]} ${fmt(b)}`).join(", ");
const fmtGestures = (s: Pick<Sung, "take" | "do" | "react" | "moves" | "cam" | "camFocus">) =>
  `${s.take ? ` ; take ${s.take}` : ""}${s.do ? ` ; do ${s.do}` : ""}${s.react ? ` ; react ${s.react}` : ""}${(s.moves ?? []).map((m) => ` ; ${m.action}${m.target ? ` ${m.target}` : ""}${m.beats !== undefined ? ` ${fmt(m.beats)}` : ""}`).join("")}${s.cam ? ` ; cam ${s.cam}${s.camFocus ? ` ${s.camFocus.join("+")}` : ""}` : ""}`;

function printSongHeader(f: Extract<SongFile, { kind: "song" }>): string[] {
  const s = f.song;
  const preset = f.style ? SONG_STYLES[f.style] : undefined;
  const sameSeats = preset?.seats && JSON.stringify(s.seats) === JSON.stringify(preset.seats);
  const expectedStage = preset?.stage === "lead" ? [s.lead] : preset?.stage;
  const sameStage = expectedStage && s.stage && JSON.stringify(s.stage) === JSON.stringify(expectedStage);
  const sameBeat = preset?.beat && s.beat && s.beat.text === preset.beat.text && s.beat.swing === preset.beat.swing;
  return [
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
}

export function printSongFile(f: SongFile): string {
  if (f.kind === "skit") {
    return [`kind: skit`, `id: ${f.id}`, `title: ${f.skit.title}`, `about: ${f.skit.description}`, ...(f.skit.lang ? [`lang: ${f.skit.lang}`] : []), ...f.skit.scenes.flatMap((sc, i) => ["", `[scene ${i + 1}]`, ...sc.map((l) => `${l.who}: "${l.say}"${fmtGestures(l)}`)])].join("\n") + "\n";
  }
  if (f.kind === "round") {
    return [`kind: round`, `id: ${f.id}`, ...f.sets.flatMap((s) => ["", `[words ${s.id}]`, `title: "${s.title}"`, ...s.lines.map((l) => `"${l}"`), `last: "${s.last}"`])].join("\n") + "\n";
  }
  const s = f.song;
  const out = printSongHeader(f);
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
