import { withSongMidi } from "./midi.ts";
import { beatsPerBar } from "./meter.ts";
import { candidates, chordInfo, scalePitch, type Chord, type CinemaCameraCue, type Piece, type ScaleMode, type ScoreEvent, type StageBlockingCue, type Track } from "./musicTypes.ts";
import type { Line, Rest, Section, Song, Sung } from "./songTypes.ts";
import { CAST, introIds } from "./voices.ts";
import { FINALE_SEATS, padOf } from "./cast/index.ts";
import { SONG_FILES } from "./songs.ts";

export type { Song, Sung };

const REGISTER: Record<string, [number, number]> = Object.fromEntries(CAST.map((v) => [v.id, v.register]));
const isRest = (l: Line | Rest): l is Rest => "rest" in l;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

interface IntroductionOptions { verses?: readonly { id: string; lyrics?: readonly string[] }[]; solo?: boolean }
interface BuildState {
  s: Song; key: Song["key"]; mode: ScaleMode; bass: string; barLength: number; intro: boolean;
  chords: Chord[]; parts: Map<string, { phrases: string[]; events: ScoreEvent[]; pads: ScoreEvent[] }>;
  cues: NonNullable<Piece["cues"]>; takes: NonNullable<Piece["takes"]>;
  blocking: StageBlockingCue[]; cameraCues: CinemaCameraCue[]; sections: { name: string; beat: number }[];
  previous: string | null; at: number;
}

const getPart = (st: BuildState, id: string) => {
  let p = st.parts.get(id);
  if (!p) st.parts.set(id, (p = { phrases: [], events: [], pads: [] }));
  return p;
};

function pushPad(st: BuildState, id: string, beat: number, degree: number, beats: number): void {
  const r = REGISTER[id], mid = (r[0] + r[1]) / 2;
  const midi = candidates([degree], st.key, st.mode, r).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  getPart(st, id).pads.push({ beat, beats, midi, text: padOf(id) });
}

function pushSung(st: BuildState, who: string, sung: Sung, at: number, src?: [number, number, number]): number {
  const phraseBeats = sum(sung.rhythm);
  if (sung.do) st.cues.push({ beat: at, who, gesture: sung.do });
  if (sung.take) st.takes.push({ beat: at, who, take: sung.take, beats: phraseBeats });
  for (const mv of sung.moves ?? []) {
    st.blocking.push({ beat: mv.action === "stall" ? at + phraseBeats : at, beats: mv.beats ?? phraseBeats, who, action: mv.action, ...(mv.target ? { target: mv.target } : {}) });
  }
  if (sung.cam) st.cameraCues.push({ beat: at, beats: phraseBeats, who, preset: sung.cam, ...(sung.camFocus ? { focus: sung.camFocus } : {}) });
  if (sung.react) {
    let target = st.previous && st.previous !== who ? st.previous : undefined;
    if (!target) {
      const pool = st.s.stage?.length ? st.s.stage : st.s.seats.map(([id]) => id);
      const others = [...new Set(pool)].filter((id) => id !== who && id !== "band");
      if (others.length) target = others[st.cues.length % others.length];
    }
    if (target) st.cues.push({ beat: at + phraseBeats - 0.25, who: target, gesture: sung.react });
  }
  st.previous = who;
  if (sung.degrees.length !== sung.rhythm.length) throw new Error(`${st.s.title}: "${sung.words}" has ${sung.degrees.length} notes and ${sung.rhythm.length} lengths`);
  const p = getPart(st, who);
  let line = p.phrases.indexOf(sung.words);
  if (line < 0 || !st.s.breath) line = p.phrases.push(sung.words) - 1;
  let beat = at;
  sung.degrees.forEach((d, j) => {
    p.events.push({ beat, beats: sung.rhythm[j], midi: scalePitch(d, st.key, st.mode), text: "", line, ...(src ? { src: [...src, j] as [number, number, number, number] } : {}) });
    beat += sung.rhythm[j];
  });
  return beat - at;
}

function emitChordsAndPads(st: BuildState, section: Section, l: Line, busy: Set<string>): void {
  const bassHasFigure = section.choir && st.s.figures?.[st.bass] && st.s.seats.some(([id]) => id === st.bass);
  let t = st.at;
  for (const [deg, beats] of l.chords) {
    st.chords.push({ ...chordInfo(((deg % 7) + 7) % 7, st.key, st.mode), beat: t, beats });
    if (st.bass !== "none" && !busy.has(st.bass) && !bassHasFigure) pushPad(st, st.bass, t, deg, beats);
    if (section.choir) for (const [id, offset] of st.s.seats) {
      if (busy.has(id)) continue;
      const fig = st.s.figures?.[id];
      if (fig) {
        let pulse = t; const total = sum(fig.rhythm);
        fig.degrees.forEach((step, i) => { const d = (beats * fig.rhythm[i]) / total; pushPad(st, id, pulse, deg + step, d); pulse += d; });
      } else if (id !== st.bass) pushPad(st, id, t, deg + offset, beats);
    }
    t += beats;
  }
}

function emitSections(st: BuildState, order: Section[], distinct: Section[], verses: readonly { id: string; lyrics?: readonly string[] }[], options: IntroductionOptions): void {
  for (const section of order) {
    const si = distinct.indexOf(section);
    st.sections.push({ name: section.name ?? `Section ${si + 1}`, beat: st.at });
    for (const [li, l] of section.lines.entries()) {
      if (isRest(l)) {
        if (options.solo) continue;
        let beat = st.at;
        for (const [degree, beats] of l.chords ?? []) { st.chords.push({ ...chordInfo(degree, st.key, st.mode), beat, beats }); beat += beats; }
        st.at += l.rest; continue;
      }
      const who = l.who ?? st.s.lead, unison = st.intro && section.name === "chorus";
      const words = st.intro && !unison ? verses.find((v) => v.id === who)?.lyrics?.[li] ?? l.words : l.words;
      const busy = new Set(unison ? verses.map((v) => v.id) : [who]);
      for (const singer of busy) pushSung(st, singer, { ...l, words }, st.at, [si, li, -1]);
      if (st.s.double && who === st.s.lead) { pushSung(st, st.s.double.id, { ...l, degrees: l.degrees.map((d) => d + st.s.double!.steps) }, st.at); busy.add(st.s.double.id); }
      const length = sum(l.rhythm) + (st.s.breath ?? 0);
      for (const [ai, w] of (l.with ?? []).entries()) {
        busy.add(w.who ?? st.s.lead);
        if ((w.offset ?? 0) + sum(w.rhythm) > length + 1e-9) throw new Error(`${st.s.title}: "${w.words}" runs past its line`);
        pushSung(st, w.who ?? st.s.lead, w, st.at + (w.offset ?? 0), [si, li, ai]);
      }
      if (Math.abs(sum(l.chords.map((c) => c[1])) - length) > 1e-9) throw new Error(`${st.s.title}: the chords under "${l.words}" last ${sum(l.chords.map((c) => c[1]))} beats, the line ${length}`);
      emitChordsAndPads(st, section, l, busy);
      st.at += length;
    }
  }
}

function finalizeTracks(st: BuildState): { tracks: Track[]; bomBassNotes: { beat: number; beats: number; midi: number; vel: number }[] } {
  const tracks: Track[] = [], bomBassNotes: { beat: number; beats: number; midi: number; vel: number }[] = [];
  for (const [id, p] of st.parts) {
    if (!p.events.length && p.pads.length > 0 && p.pads.every((e) => e.text.trim().toLowerCase() === "bom") && id !== st.s.lead) {
      for (const e of p.pads) bomBassNotes.push({ beat: e.beat, beats: e.beats, midi: e.midi, vel: 84 });
      continue;
    }
    const r = REGISTER[id] ?? [54, 72];
    if (p.events.length) {
      const mean = sum(p.events.map((e) => e.midi)) / p.events.length, mid = (r[0] + r[1]) / 2;
      const fixed = st.intro ? CAST.find((v) => v.id === id)?.octave ?? 0 : st.s.registers?.[id];
      const shift = fixed ?? (id === st.s.double?.id ? st.s.double.shift : 12 * Math.round((mid - mean) / 12));
      for (const e of p.events) e.midi += shift;
    }
    tracks.push({ id, events: [...p.events, ...p.pads].sort((a, b) => a.beat - b.beat), ...(p.phrases.length ? { phrases: p.phrases } : {}) });
  }
  if (st.s.trackOrder) { const ord = st.s.trackOrder; tracks.sort((a, b) => ord.indexOf(a.id) - ord.indexOf(b.id)); }
  else if (!st.intro) tracks.sort((a, b) => (a.id === st.s.lead ? -1 : b.id === st.s.lead ? 1 : 0));
  return { tracks, bomBassNotes };
}

export function buildSong(s: Song, options: IntroductionOptions = {}): Piece {
  const intro = s.arrangement === "introduction";
  const verses = options.verses ?? (intro ? s.sections.filter((sec) => introIds.includes(sec.name ?? "")).map((sec) => ({ id: sec.name!, lyrics: undefined })) : []);
  const st: BuildState = { s, key: s.key, mode: s.mode ?? "major", bass: s.bass ?? (s.seats.length ? "clank" : "none"), barLength: beatsPerBar(s.meter), intro, chords: [], parts: new Map(), cues: [], takes: [], blocking: [], cameraCues: [], sections: [], previous: null, at: 0 };
  if (!intro && !s.noIntro) {
    st.chords.push({ ...chordInfo(0, st.key, st.mode), beat: 0, beats: st.barLength });
    if (st.bass !== "none") pushPad(st, st.bass, 0, 0, st.barLength);
    st.sections.push({ name: "Intro", beat: 0 });
    st.at = st.barLength;
  }
  const order = intro ? verses.map((v) => s.sections.find((sec) => sec.name === v.id) ?? { ...s.sections[0], name: v.id, lines: s.sections[0].lines.map((l) => (isRest(l) ? l : { ...l, who: v.id })) }) : s.sections;
  if (intro && !options.solo) order.push(s.sections.find((sec) => sec.name === "chorus")!);
  emitSections(st, order, [...new Set(s.sections)], verses, options);
  if (s.finale) {
    st.chords.push({ ...chordInfo(0, st.key, st.mode), beat: st.at, beats: st.barLength });
    for (const [id, d] of FINALE_SEATS) if (id !== s.lead && id !== s.double?.id && (!s.stage || s.stage.includes(id))) pushPad(st, id, st.at, d, st.barLength);
    const fn = s.finale.notes ?? { degrees: [s.finale.degree], rhythm: [st.barLength] };
    if (Math.abs(sum(fn.rhythm) - st.barLength) > 1e-9) throw new Error(`${s.title}: the finale must fill one bar`);
    pushSung(st, s.lead, { words: s.finale.word, ...fn }, st.at);
    if (s.double) pushSung(st, s.double.id, { words: s.finale.word, ...fn, degrees: fn.degrees.map((d) => d + s.double!.steps) }, st.at);
    st.sections.push({ name: "Finale", beat: st.at });
    st.at += st.barLength;
  }
  const { tracks, bomBassNotes } = finalizeTracks(st);
  const pluck = intro ? st.chords.flatMap((c) => Array(c.beats).fill(scalePitch(c.degree, st.key, st.mode) - 24)) : undefined;
  const band = bomBassNotes.length ? [{ id: "bass" as const, channel: 10, program: 33, notes: bomBassNotes }] : undefined;
  return { kind: intro ? "intro" : "motesong", lead: s.lead, ...(s.lang ? { lang: s.lang } : {}), ...(pluck ? { pluck } : {}), ...(band ? { band } : {}), sections: st.sections, title: s.title, key: st.key, mode: st.mode, bpm: s.bpm, ...(s.meter ? { meter: s.meter } : {}), beats: st.at, chords: st.chords, tracks, description: s.description, ...(s.world ? { world: s.world } : {}), beat: s.beat, cues: st.cues, ...(st.takes.length ? { takes: st.takes } : {}), ...(st.blocking.length ? { blocking: st.blocking } : {}), ...(st.cameraCues.length ? { cameraCues: st.cameraCues } : {}), ...(s.stage ? { stage: s.stage } : {}) };
}

export const SONGBOOK = SONG_FILES.flatMap((f) =>
  f.kind === "song" ? [{ id: f.id, tab: f.tab.trim() || f.song.title.trim() || f.id, song: f.song, make: () => withSongMidi(f.id, buildSong(f.song)) }] : [],
);
export type SongId = string;
