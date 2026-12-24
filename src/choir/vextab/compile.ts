import { accompanimentChannels, authoredBandParts, BAND_SETUP, type BandPart } from "../band.ts";
import { isPadOnlyText } from "../bubbles/timing.ts";
import type { Chord, Piece, Track } from "../music.ts";
import { resolvePerformerIdentity } from "../performer.ts";
import { resolveVoiceColorPair } from "../voiceColors.ts";
import type { MoppetVoice } from "../voices.ts";
import {
  aliasId, buildBars, cleanText, GRID, midiToVexPitch, sliceBars,
  snap, splitDuration, trackSyllables, vexKeySignature,
  type BarSlice, type BarSpec, type EventItem, type RefPayload, type ScoreNoteRef, type Syl,
} from "./helpers.ts";

export interface PieceToVexTabOptions {
  readonly voices?: readonly MoppetVoice[];
  readonly studio404?: boolean;
  readonly includeBand?: boolean;
  readonly surface?: "paper" | "dark";
  readonly scale?: number;
  readonly mode?: "conductor" | "parts";
}

interface WriterState { out: string; notes: ScoreNoteRef[]; bars: BarSpec[]; chordsByBar: Chord[][]; useFlats: boolean; chordInk: string }
interface SingerMeta { tr: Track; name: string; ink: string; inkAlias: string; cueAlias: string; syls: Syl[] }

function emitBarMeasures(w: WriterState, slicesByBar: BarSlice[][], showMarks: boolean, useNoteInkAlias: boolean): void {
  let lastLyricKey = "";
  slicesByBar.forEach((sls, b) => sls.forEach((s, i) => { if (s.lyric?.text && !s.lyric.melisma && cleanText(s.lyric.text)) lastLyricKey = `${b}:${i}`; }));
  let prevPitches = new Set<string>();
  for (let bIdx = 0; bIdx < w.bars.length; bIdx++) {
    const bar = w.bars[bIdx]!, barLen = snap(bar.end - bar.start), barChords = showMarks ? (w.chordsByBar[bIdx] ?? []) : [];
    const chordAt = (rel: number) => { const c = barChords.find((ch) => Math.abs(snap(ch.beat - bar.start) - rel) < GRID * 0.6); return c?.name ? `symbol "${cleanText(c.name)}" ink ${w.chordInk}` : undefined; };
    w.out += "    ";
    let firstTok = true, cursor = 0, lastDur = "";
    const pushTok = (tok: string, ref?: RefPayload) => { if (!firstTok) w.out += " "; firstTok = false; const s = w.out.length; w.out += tok; if (ref) w.notes.push({ start: s, end: w.out.length, ...ref }); };
    if (bar.printMeter && bar.signature) pushTok(`meter ${bar.signature}`);
    if (showMarks && bar.rehearsal) pushTok(`mark "${cleanText(bar.rehearsal)}"`);
    const emitRest = (fromRel: number, dur: number) => {
      let at = fromRel;
      for (const [beats, code] of splitDuration(dur)) { if (code !== lastDur) pushTok((lastDur = code)); const sym = chordAt(at); pushTok(sym ? `rest[${sym}]` : "rest"); at = snap(at + beats); prevPitches = new Set(); }
    };
    (slicesByBar[bIdx] ?? []).forEach((sl, sIdx) => {
      if (sl.relStart > cursor + 1e-6) { emitRest(cursor, sl.relStart - cursor); cursor = sl.relStart; }
      const atoms = splitDuration(sl.relEnd - sl.relStart);
      if (!atoms.length) return;
      const pitches = [...new Set(sl.midis)].sort((a, b) => a - b).map((m) => midiToVexPitch(m, w.useFlats));
      atoms.forEach(([beats, code], aIdx) => {
        if (code !== lastDur) pushTok((lastDur = code));
        const tieP = (p: string) => (aIdx > 0 || sl.startsFromPrevBar) && prevPitches.has(p);
        const pitchExpr = pitches.length === 1 ? pitches[0]! : `(${pitches.map((p) => (tieP(p) ? `${p}[tie]` : p)).join(" ")})`;
        const attrs: string[] = [];
        if (pitches.length === 1 && tieP(pitches[0]!)) attrs.push("tie");
        if (useNoteInkAlias && sl.inkAlias) attrs.push(sl.inkAlias);
        if (aIdx === 0 && sl.cueAlias) attrs.push(sl.cueAlias);
        const sym = chordAt(snap(cursor));
        if (sym) attrs.push(sym);
        const lyrTxt = aIdx === 0 && sl.lyric?.text && !sl.lyric.melisma ? cleanText(sl.lyric.text) : "";
        if (lyrTxt) attrs.push(`lyric "${lyrTxt}"${sl.lyric!.hyphen && `${bIdx}:${sIdx}` !== lastLyricKey ? " hyphen" : atoms.length > 1 ? ` extend=${atoms.length - 1}` : ""}`);
        pushTok(attrs.length ? `${pitchExpr}[${attrs.join(", ")}]` : pitchExpr, aIdx === 0 ? sl.ref : undefined);
        prevPitches = new Set(pitches);
        cursor = snap(cursor + beats);
      });
    });
    if (barLen > cursor + 1e-6) emitRest(cursor, barLen - cursor);
    pushTok(bIdx === w.bars.length - 1 ? "bar final" : "|");
    w.out += "\n";
  }
}

function toSingerItems(m: SingerMeta, lexicalOnly: boolean): EventItem[] {
  const all = m.tr.events.map((ev, eventIndex) => ({ ev, eventIndex, syl: m.syls[eventIndex] }));
  const picked = lexicalOnly ? all.filter(({ ev }) => ev.line !== undefined || !isPadOnlyText(ev.text)) : all;
  return (picked.length ? picked : all).map(({ ev, eventIndex, syl }) => ({
    beat: ev.beat, beats: ev.beats, midi: ev.midi, lyric: syl, singerName: m.name, inkAlias: m.inkAlias, cueAlias: m.cueAlias,
    ref: { trackId: m.tr.id, eventIndex, singerName: m.name, ink: m.ink, midi: ev.midi, beat: ev.beat, beats: ev.beats, lyric: syl?.text || ev.text || "", lineIndex: ev.line },
  }));
}

function toBandItems(parts: readonly BandPart[], isDark: boolean): EventItem[] {
  return parts.flatMap((b) => {
    const spec = BAND_SETUP[b.id];
    const partLabel = spec ? `GM ${spec.name}` : `GM ${b.id}`;
    return b.notes.map((n, noteIdx) => ({
      beat: n.beat, beats: n.beats, midi: n.midi,
      ref: { kind: "band" as const, trackId: `band:${b.id}`, bandPartId: b.id, program: b.program, channel: b.channel, eventIndex: noteIdx, singerName: partLabel, ink: isDark ? "#F5B851" : "#8A5212", midi: n.midi, beat: n.beat, beats: n.beats, lyric: "" },
    }));
  });
}

function appendDrumsStaff(w: WriterState, piece: Piece, band: BandPart[], mode: "conductor" | "parts", bandInk: string): void {
  const authoredDrumNotes = band.find((b) => b.id === "drums")?.notes ?? [];
  const rawDrums = (authoredDrumNotes.length ? authoredDrumNotes : null) ?? (piece.beat?.notes?.length ? piece.beat.notes : null) ?? accompanimentChannels(piece).drumNotes;
  const gmTok = (m: number) => ([35, 36, 41, 43, 45].includes(m) ? "kick" : [37, 38, 39, 40].includes(m) ? "snare" : [42, 44, 46, 49, 51, 52, 55, 57, 59].includes(m) ? "hat" : null);
  const drumByBar = w.bars.map((bar) => {
    const map = new Map<number, Set<string>>();
    for (const n of rawDrums) { const tok = n.beat >= bar.start - 1e-4 && n.beat < bar.end - 1e-4 ? gmTok(n.midi) : null; if (tok) { const r = Math.max(0, snap(n.beat - bar.start)); map.set(r, (map.get(r) ?? new Set()).add(tok)); } }
    return map;
  });
  if (!drumByBar.some((m) => m.size > 0) || (mode !== "parts" && (drumByBar[0]?.size ?? 0) === 0)) return;
  const dLines = w.bars.map((bar, bIdx) => {
    const barLen = snap(bar.end - bar.start), hits = drumByBar[bIdx]!, starts = [...hits.keys()].sort((a, b) => a - b), toks: string[] = [];
    if (bar.printMeter && bar.signature) toks.push(`meter ${bar.signature}`);
    let cur = 0, lastD = "";
    const rest = (d: number) => splitDuration(d).forEach(([, c]) => { if (c !== lastD) toks.push((lastD = c)); toks.push("rest"); });
    starts.forEach((relS, i) => {
      if (relS > cur + 1e-6) { rest(relS - cur); cur = relS; }
      const inst = [...hits.get(relS)!], expr = inst.length === 1 ? inst[0]! : `(${inst.join(" ")})`;
      splitDuration(Math.min(1, (i + 1 < starts.length ? starts[i + 1]! : barLen) - relS)).forEach(([b, c], a) => { if (c !== lastD) toks.push((lastD = c)); toks.push(a === 0 ? expr : "rest"); cur = snap(cur + b); });
    });
    if (barLen > cur + 1e-6) rest(barLen - cur);
    return `    ${toks.join(" ")} ${bIdx === w.bars.length - 1 ? "bar final" : "|"}`;
  });
  w.out += `drums drums {\n  name "Drums" shortName "Dr." ink ${bandInk}\n${dLines.join("\n")}\n}\n\n`;
}

function avgTrackMidi(m: SingerMeta): number {
  const evs = m.tr.events;
  return evs.reduce((s, e) => s + e.midi, 0) / Math.max(1, evs.length);
}

function emitVocalGroup(
  w: WriterState,
  group: readonly SingerMeta[],
  id: string,
  name: string,
  shortName: string,
  clef: "treble" | "bass",
  keyToken: string,
  staffInk: string,
  showMarks: boolean,
): void {
  const lex = group.flatMap((m) => toSingerItems(m, true));
  const items = lex.length ? lex : group.flatMap((m) => toSingerItems(m, false));
  if (!items.length) return;
  w.out += `staff ${id} {\n  name "${name}" shortName "${shortName}" clef ${clef} key ${keyToken} ink ${staffInk}\n`;
  emitBarMeasures(w, sliceBars(w.bars, items, true), showMarks, true);
  w.out += "}\n\n";
}

function emitConductorVocals(w: WriterState, singerMeta: readonly SingerMeta[], keyToken: string, staffInk: string): void {
  const high = singerMeta.filter((m) => avgTrackMidi(m) >= 55);
  const low = singerMeta.filter((m) => avgTrackMidi(m) < 55);
  if (high.length > 0 && low.length > 0) {
    emitVocalGroup(w, high, "vocals_high", "Vocals", "Voc.", "treble", keyToken, staffInk, true);
    emitVocalGroup(w, low, "vocals_low", "Low Voc.", "Low.", "bass", keyToken, staffInk, false);
    return;
  }
  const clef = high.length > 0 ? "treble" : "bass";
  emitVocalGroup(w, singerMeta, "vocals", "Vocals", "Voc.", clef, keyToken, staffInk, true);
}

export function compilePieceToVexTab(piece: Piece, opts: PieceToVexTabOptions = {}): { source: string; notes: ScoreNoteRef[] } {
  const studio404 = opts.studio404 ?? true, includeBand = opts.includeBand ?? true, mode = opts.mode ?? "conductor", isDark = opts.surface === "dark";
  const staffInk = isDark ? "#E6DEC8" : "#261F18", bandInk = isDark ? "#9E9484" : "#6B6052", chordInk = isDark ? "#E8B866" : "#8A5212";
  const meter = piece.meter?.trim() || "4/4", bpm = Math.max(40, Math.round(piece.bpm || 108));
  const { keyToken, useFlats } = vexKeySignature(piece.key, piece.mode);
  const bars = buildBars(piece, meter);
  const chordsByBar = bars.map((b) => (piece.chords ?? []).filter((c) => c.beat >= b.start - 1e-4 && c.beat < b.end - 1e-4));
  const activeTracks = piece.tracks.filter((t) => t.events.length > 0);
  const aliases = new Map<string, string>();
  const singerMeta: SingerMeta[] = activeTracks.map((tr, tIdx) => {
    const v = opts.voices?.find((x) => x.id === tr.id), ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : null;
    const name = ident ? ident.name : tr.id, pair = resolveVoiceColorPair(ident?.artKey ?? tr.id, tIdx, ident?.color), ink = isDark ? pair.stage : pair.paper;
    const slug = aliasId(tr.id), inkAlias = `v_${slug}`, cueAlias = `c_${slug}`;
    aliases.set(inkAlias, `ink ${ink}`); aliases.set(cueAlias, `label \\"${cleanText(name)}\\" above style bold ink ${ink}`);
    return { tr, name, ink, inkAlias, cueAlias, syls: trackSyllables(tr, piece.lang) };
  });
  const header = [
    `layout {\n  spacing optical\n  scale ${Number((opts.scale ?? 0.64).toFixed(2))}\n  firstSystemIndent 18\n  rowGap 18\n  heading {\n    align center\n    title "${cleanText(piece.title)}"\n    tempo "${cleanText(`${piece.key} ${piece.mode} · ${bpm} BPM`)}"\n    composer "Studio 404"\n  }\n}`,
    `meter ${meter}`, "measureNumbers on", `play { tempo ${bpm} performer human }`, "edition { paper Letter compressRests on }",
    ...(mode === "conductor" && piece.kind !== "round" && activeTracks.length > 2 ? [...aliases].map(([k, v]) => `alias ${k} = "${v}"`) : []),
  ].join("\n") + "\n\n";
  const w: WriterState = { out: header, notes: [], bars, chordsByBar, useFlats, chordInk };
  if (mode === "parts" || piece.kind === "round" || activeTracks.length <= 2) {
    singerMeta.forEach((m, idx) => {
      const items = toSingerItems(m, true), clef = items.reduce((s, e) => s + e.midi, 0) / Math.max(1, items.length) < 57 ? "bass" : "treble";
      w.out += `staff ${m.tr.id} {\n  name "${cleanText(m.name)}" shortName "${cleanText(m.name.slice(0, 3))}." clef ${clef} key ${keyToken} ink ${m.ink}\n`;
      emitBarMeasures(w, sliceBars(bars, items, false), idx === 0, false); w.out += "}\n\n";
    });
  } else {
    emitConductorVocals(w, singerMeta, keyToken, staffInk);
  }
  if (includeBand) {
    const band = authoredBandParts(piece), upper = toBandItems(band.filter((b) => b.id !== "drums" && b.id !== "bass"), isDark);
    const lowerBand = toBandItems(band.filter((b) => b.id === "bass"), isDark);
    const lower: EventItem[] = lowerBand.length > 0 ? lowerBand : (piece.pluck ?? []).flatMap((m, i) => (m == null ? [] : [{ beat: i, beats: 1, midi: Math.max(28, Math.min(84, Math.round(m))) }]));
    if (upper.length || lower.length) {
      w.out += `piano band {\n  name "" shortName "" key ${keyToken} ink ${bandInk}\n  upper {\n    name "Keys" shortName "Keys"\n`;
      emitBarMeasures(w, sliceBars(bars, upper, false), activeTracks.length === 0, false);
      w.out += `  }\n  lower {\n    name "Bass" shortName "Bass"\n`;
      emitBarMeasures(w, sliceBars(bars, lower, false), false, false); w.out += "  }\n}\n\n";
    }
    appendDrumsStaff(w, piece, band, mode, bandInk);
  }
  return { source: w.out.trimEnd() + "\n", notes: w.notes };
}
