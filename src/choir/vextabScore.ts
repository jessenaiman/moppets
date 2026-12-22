/**
 * Compact bidirectional Piece <-> VexTab 7 (Grammar v2) compiler with `alias` style inheritance
 * and exact UTF-16 `ScoreNoteRef` spans for direct SVG grab-and-drag note editing.
 */
import { parseScore as rawParseScore, ScoreV2Error, type ScoreV2 } from "vextab/parse";
import { accompanimentChannels, authoredBandParts, BAND_SETUP, type BandId, type BandPart } from "./band.ts";
import { isPadOnlyText } from "./bubbles.ts";
import { measures } from "./meter.ts";
import type { KeyName, Piece, ScaleMode, ScoreEvent, Track } from "./music.ts";
import { resolvePerformerIdentity } from "./performer.ts";
import { sungSyllables } from "./plan.ts";
import { resolveVoiceColorPair } from "./voiceColors.ts";
import type { MoppetVoice } from "./voices.ts";

export { ScoreV2Error, type ScoreV2 };
export const parseScore = (source: string): ScoreV2 => rawParseScore(source, { capacity: "large" });

const GRID = 0.25;
const snap = (b: number) => Math.round(b / GRID) * GRID;
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
const SEMI: Record<string, number> = { C: 0, "D♭": 1, Db: 1, D: 2, "E♭": 3, Eb: 3, E: 4, F: 5, "F♯": 6, "F#": 6, G: 7, "A♭": 8, Ab: 8, A: 9, "B♭": 10, Bb: 10, B: 11 };
const MODE_SHIFT: Record<ScaleMode, number> = { major: 0, lydian: 7, mixolydian: 5, dorian: 10, minor: 3, aeolian: 3, phrygian: 8 };
const MAJOR_SIG: readonly [string, boolean][] = [
  ["C", false], ["Db", true], ["D", false], ["Eb", true], ["E", false], ["F", true],
  ["F#", false], ["G", false], ["Ab", true], ["A", false], ["Bb", true], ["B", false],
];
const DUR_ATOMS = [[4, ":w"], [3, ":h."], [2, ":h"], [1.5, ":q."], [1, ":q"], [0.75, ":8."], [0.5, ":8"], [0.25, ":16"]] as const;

export function vexKeySignature(key: KeyName, mode: ScaleMode = "major"): { keyToken: string; useFlats: boolean } {
  const [keyToken, useFlats] = MAJOR_SIG[((SEMI[key] ?? 0) + (MODE_SHIFT[mode] ?? 0)) % 12] ?? ["C", false];
  return { keyToken, useFlats };
}

export function midiToVexPitch(midi: number, useFlats: boolean): string {
  const m = Math.max(24, Math.min(96, Math.round(midi)));
  return `${(useFlats ? FLATS : SHARPS)[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export function vexPitchToMidi(pitch: string): number {
  const m = /^([A-Ga-g])([#bn]{0,2})(-?\d+)$/.exec(pitch.trim());
  if (!m) return 60;
  let semi = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as Record<string, number>)[m[1]!.toUpperCase()] ?? 0;
  for (const acc of m[2]!) semi += acc === "#" ? 1 : acc === "b" ? -1 : 0;
  return (Number(m[3]!) + 1) * 12 + semi;
}

function splitDuration(beats: number): (typeof DUR_ATOMS)[number][] {
  let rem = Math.max(0, snap(beats)), guard = 0;
  const out: (typeof DUR_ATOMS)[number][] = [];
  while (rem >= GRID - 1e-6 && guard++ < 32) {
    const atom = DUR_ATOMS.find(([b]) => b <= rem + 1e-6) ?? DUR_ATOMS[7];
    out.push(atom);
    rem = snap(rem - atom[0]);
  }
  return out;
}

const cleanText = (s = "") => s.replace(/\\/g, "").replace(/"/g, "'").replace(/\s+/g, " ").trim();
const aliasId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "v";
const fracBeats = (f: string) => { const [n, d] = f.split("/").map(Number); return n && d ? (n * 4) / d : 1; };

interface Syl { text: string; hyphen: boolean; melisma: boolean }

function trackSyllables(track: Track, lang: Piece["lang"] = "en"): Syl[] {
  const byLine = new Map<number, ScoreEvent[]>();
  for (const ev of track.events) if (ev.line !== undefined) byLine.set(ev.line, [...(byLine.get(ev.line) ?? []), ev]);
  const map = new Map<ScoreEvent, Syl>();
  for (const [li, evs] of byLine) {
    const phrase = track.phrases?.[li] ?? "";
    const syls = phrase ? sungSyllables(phrase, lang) : [];
    evs.forEach((ev, i) => {
      const s = syls[i], raw = (s?.text || ev.text || "").trim();
      map.set(ev, { text: raw, hyphen: Boolean(s && !s.wordEnd && syls[i + 1] && !syls[i + 1]!.melisma), melisma: Boolean(s?.melisma || raw === "~" || raw === "-") });
    });
  }
  return track.events.map((ev) => map.get(ev) ?? { text: isPadOnlyText((ev.text || "").trim()) ? "" : (ev.text || "").trim(), hyphen: false, melisma: ev.text === "~" || ev.text === "-" });
}

export interface ScoreNoteRef {
  readonly start: number;
  readonly end: number;
  readonly kind?: "vocal" | "band";
  readonly trackId: string;
  readonly bandPartId?: BandId;
  readonly program?: number;
  readonly channel?: number;
  readonly eventIndex: number;
  readonly singerName: string;
  readonly ink: string;
  readonly midi: number;
  readonly beat: number;
  readonly beats: number;
  readonly lyric: string;
  readonly lineIndex?: number;
}

type RefPayload = Omit<ScoreNoteRef, "start" | "end">;
interface EventItem { beat: number; beats: number; midi: number; lyric?: Syl; singerName?: string; inkAlias?: string; cueAlias?: string; ref?: RefPayload }
interface BarSlice { relStart: number; relEnd: number; midis: number[]; startsFromPrevBar: boolean; lyric?: Syl; inkAlias?: string; cueAlias?: string; ref?: RefPayload }

function sliceBars(bars: readonly { start: number; end: number }[], items: readonly EventItem[], withCues: boolean): BarSlice[][] {
  let prevSinger = "";
  return bars.map((bar) => {
    const barLen = snap(bar.end - bar.start);
    const active = items.filter((it) => snap(it.beat + it.beats) > bar.start + 1e-6 && snap(it.beat) < bar.end - 1e-6).sort((a, b) => a.beat - b.beat || b.midi - a.midi);
    const byStart = new Map<number, EventItem[]>();
    for (const it of active) { const s = Math.max(0, snap(it.beat - bar.start)); byStart.set(s, [...(byStart.get(s) ?? []), it]); }
    const starts = [...byStart.keys()].sort((a, b) => a - b);
    return starts.flatMap((relS, idx) => {
      const grp = byStart.get(relS)!, nextS = idx + 1 < starts.length ? starts[idx + 1]! : barLen;
      const relE = Math.max(relS + GRID, Math.min(nextS, Math.max(...grp.map((g) => Math.min(barLen, snap(g.beat + g.beats - bar.start))))));
      if (relE <= relS + 1e-6 || relS >= barLen - 1e-6) return [];
      const pri = grp.find((g) => g.lyric?.text && !g.lyric.melisma) ?? grp[0]!;
      const startsInBar = snap(pri.beat) >= bar.start - 1e-6;
      const cueAlias = withCues && startsInBar && pri.singerName && pri.singerName !== prevSinger ? ((prevSinger = pri.singerName), pri.cueAlias) : undefined;
      return [{ relStart: relS, relEnd: relE, midis: grp.map((g) => g.midi), startsFromPrevBar: relS < 1e-6 && grp.some((g) => snap(g.beat) < bar.start - 1e-6), lyric: startsInBar ? pri.lyric : undefined, inkAlias: pri.inkAlias, cueAlias, ref: startsInBar ? pri.ref : undefined }];
    });
  });
}

export interface PieceToVexTabOptions {
  readonly voices?: readonly MoppetVoice[];
  readonly studio404?: boolean;
  readonly includeBand?: boolean;
  readonly surface?: "paper" | "dark";
  readonly scale?: number;
  readonly mode?: "conductor" | "parts";
}

export interface VexTabPartOption { readonly id: string; readonly label: string; readonly kind: "conductor" | "singer" | "band" | "drums" }

export function listVexTabParts(piece: Piece, voices: readonly MoppetVoice[], studio404 = true): VexTabPartOption[] {
  const out: VexTabPartOption[] = [{ id: "conductor", label: "Conductor", kind: "conductor" }];
  for (const tr of piece.tracks) {
    if (!tr.events.length) continue;
    const v = voices.find((x) => x.id === tr.id);
    out.push({ id: tr.id, label: v ? resolvePerformerIdentity(v, studio404, piece.title).name : tr.id, kind: "singer" });
  }
  const band = authoredBandParts(piece);
  if (band.some((b) => b.id !== "drums" && b.notes.length > 0) || (piece.pluck?.length ?? 0) > 0) {
    out.push({ id: "band", label: "Keys / Bass", kind: "band" });
  }
  if ((piece.beat?.notes?.length ?? 0) > 0 || band.some((b) => b.id === "drums" && b.notes.length > 0) || accompanimentChannels(piece).drumNotes.length > 0) {
    out.push({ id: "drums", label: "Drums", kind: "drums" });
  }
  return out;
}

export function compilePieceToVexTab(piece: Piece, opts: PieceToVexTabOptions = {}): { source: string; notes: ScoreNoteRef[] } {
  const studio404 = opts.studio404 ?? true, includeBand = opts.includeBand ?? true, mode = opts.mode ?? "conductor", isDark = opts.surface === "dark";
  const staffInk = isDark ? "#E6DEC8" : "#261F18", bandInk = isDark ? "#9E9484" : "#6B6052", chordInk = isDark ? "#E8B866" : "#8A5212";
  const meter = piece.meter?.trim() || "4/4", bpm = Math.max(40, Math.round(piece.bpm || 108));
  const { keyToken, useFlats } = vexKeySignature(piece.key, piece.mode);
  const meterBeats = fracBeats(meter), rawBars = measures(piece).filter((b) => snap(b.end - b.start) >= GRID);
  const secByBar = new Map<number, string>();
  let lastMarkNorm = "";
  for (const sec of piece.sections ?? []) {
    const idx = rawBars.findIndex((b) => sec.beat >= b.start - 1e-4 && sec.beat < b.end - 1e-4), norm = sec.name.trim().toLowerCase();
    if (idx >= 0 && !secByBar.has(idx) && norm !== lastMarkNorm) { secByBar.set(idx, sec.name.trim()); lastMarkNorm = norm; }
  }
  const bars = (rawBars.length ? rawBars : [{ start: 0, end: meterBeats, signature: meter, printMeter: true }]).map((b, i) => ({
    start: snap(b.start), end: Math.max(snap(b.start) + fracBeats(b.signature || meter), snap(b.end)),
    signature: b.signature || meter, printMeter: i > 0 && Boolean(b.printMeter), rehearsal: secByBar.get(i),
  }));
  const chordsByBar = bars.map((b) => (piece.chords ?? []).filter((c) => c.beat >= b.start - 1e-4 && c.beat < b.end - 1e-4));

  const activeTracks = piece.tracks.filter((t) => t.events.length > 0);
  const aliases = new Map<string, string>();
  const singerMeta = activeTracks.map((tr, tIdx) => {
    const v = opts.voices?.find((x) => x.id === tr.id), ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : null;
    const name = ident ? ident.name : tr.id;
    const pair = resolveVoiceColorPair(ident?.artKey ?? tr.id, tIdx, ident?.color), ink = isDark ? pair.stage : pair.paper;
    const slug = aliasId(tr.id), inkAlias = `v_${slug}`, cueAlias = `c_${slug}`;
    aliases.set(inkAlias, `ink ${ink}`);
    aliases.set(cueAlias, `label \\"${cleanText(name)}\\" above style bold ink ${ink}`);
    return { tr, name, ink, inkAlias, cueAlias, syls: trackSyllables(tr, piece.lang) };
  });

  const notes: ScoreNoteRef[] = [];
  let out = [
    `layout {\n  spacing optical\n  scale ${Number((opts.scale ?? 0.64).toFixed(2))}\n  firstSystemIndent 18\n  rowGap 18\n  heading {\n    align center\n    title "${cleanText(piece.title)}"\n    tempo "${cleanText(`${piece.key} ${piece.mode} · ${bpm} BPM`)}"\n    composer "Studio 404"\n  }\n}`,
    `meter ${meter}`, "measureNumbers on", `play { tempo ${bpm} performer human }`, "edition { paper Letter compressRests on }",
    ...(mode === "conductor" && activeTracks.length > 2 ? [...aliases].map(([k, v]) => `alias ${k} = "${v}"`) : []),
  ].join("\n") + "\n\n";

  const appendMeasures = (slicesByBar: BarSlice[][], showMarks: boolean, useNoteInkAlias: boolean) => {
    let lastLyricKey = "";
    slicesByBar.forEach((sls, b) => sls.forEach((s, i) => { if (s.lyric?.text && !s.lyric.melisma && cleanText(s.lyric.text)) lastLyricKey = `${b}:${i}`; }));
    let prevPitches = new Set<string>();
    for (let bIdx = 0; bIdx < bars.length; bIdx++) {
      const bar = bars[bIdx]!, barLen = snap(bar.end - bar.start), barChords = showMarks ? (chordsByBar[bIdx] ?? []) : [];
      const chordAt = (rel: number) => { const c = barChords.find((ch) => Math.abs(snap(ch.beat - bar.start) - rel) < GRID * 0.6); return c?.name ? `symbol "${cleanText(c.name)}" ink ${chordInk}` : undefined; };
      out += "    ";
      let firstTok = true, cursor = 0, lastDur = "";
      const pushTok = (tok: string, ref?: RefPayload) => { if (!firstTok) out += " "; firstTok = false; const s = out.length; out += tok; if (ref) notes.push({ start: s, end: out.length, ...ref }); };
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
        const pitches = [...new Set(sl.midis)].sort((a, b) => a - b).map((m) => midiToVexPitch(m, useFlats));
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
          if (lyrTxt) {
            let l = `lyric "${lyrTxt}"`;
            if (sl.lyric!.hyphen && `${bIdx}:${sIdx}` !== lastLyricKey) l += " hyphen";
            else if (atoms.length > 1) l += ` extend=${atoms.length - 1}`;
            attrs.push(l);
          }
          pushTok(attrs.length ? `${pitchExpr}[${attrs.join(", ")}]` : pitchExpr, aIdx === 0 ? sl.ref : undefined);
          prevPitches = new Set(pitches);
          cursor = snap(cursor + beats);
        });
      });
      if (barLen > cursor + 1e-6) emitRest(cursor, barLen - cursor);
      pushTok(bIdx === bars.length - 1 ? "bar final" : "|");
      out += "\n";
    }
  };

  const toItems = (m: (typeof singerMeta)[number], lexicalOnly: boolean): EventItem[] => {
    const all = m.tr.events.map((ev, eventIndex) => ({ ev, eventIndex, syl: m.syls[eventIndex] }));
    const picked = lexicalOnly ? all.filter(({ ev }) => ev.line !== undefined || !isPadOnlyText(ev.text)) : all;
    return (picked.length ? picked : all).map(({ ev, eventIndex, syl }) => ({
      beat: ev.beat, beats: ev.beats, midi: ev.midi, lyric: syl, singerName: m.name, inkAlias: m.inkAlias, cueAlias: m.cueAlias,
      ref: { trackId: m.tr.id, eventIndex, singerName: m.name, ink: m.ink, midi: ev.midi, beat: ev.beat, beats: ev.beats, lyric: syl?.text || ev.text || "", lineIndex: ev.line },
    }));
  };

  if (mode === "parts" || activeTracks.length <= 2) {
    singerMeta.forEach((m, idx) => {
      const items = toItems(m, true), clef = items.reduce((s, e) => s + e.midi, 0) / Math.max(1, items.length) < 57 ? "bass" : "treble";
      out += `staff ${m.tr.id} {\n  name "${cleanText(m.name)}" shortName "${cleanText(m.name.slice(0, 3))}." clef ${clef} key ${keyToken} ink ${m.ink}\n`;
      appendMeasures(sliceBars(bars, items, false), idx === 0, false);
      out += "}\n\n";
    });
  } else {
    const lex = singerMeta.flatMap((m) => toItems(m, true)), items = lex.length ? lex : singerMeta.flatMap((m) => toItems(m, false));
    const clef = items.reduce((s, e) => s + e.midi, 0) / Math.max(1, items.length) < 52 ? "bass" : "treble";
    out += `staff vocals {\n  name "Vocals" shortName "Voc." clef ${clef} key ${keyToken} ink ${staffInk}\n`;
    appendMeasures(sliceBars(bars, items, true), true, true);
    out += "}\n\n";
  }

  if (includeBand) {
    const band = authoredBandParts(piece);
    const toBandItems = (parts: readonly BandPart[]): EventItem[] =>
      parts.flatMap((b) => {
        const spec = BAND_SETUP[b.id];
        const partLabel = spec ? `GM ${spec.name}` : `GM ${b.id}`;
        return b.notes.map((n, noteIdx) => ({
          beat: n.beat,
          beats: n.beats,
          midi: n.midi,
          ref: {
            kind: "band" as const,
            trackId: `band:${b.id}`,
            bandPartId: b.id,
            program: b.program,
            channel: b.channel,
            eventIndex: noteIdx,
            singerName: partLabel,
            ink: isDark ? "#F5B851" : "#8A5212",
            midi: n.midi,
            beat: n.beat,
            beats: n.beats,
            lyric: "",
          },
        }));
      });
    const upper = toBandItems(band.filter((b) => b.id !== "drums" && b.id !== "bass"));
    const lowerBand = toBandItems(band.filter((b) => b.id === "bass"));
    const lower: EventItem[] =
      lowerBand.length > 0
        ? lowerBand
        : (piece.pluck ?? []).flatMap((midiVal, beatIdx) =>
            midiVal == null
              ? []
              : [
                  {
                    beat: beatIdx,
                    beats: 1,
                    midi: Math.max(28, Math.min(84, Math.round(midiVal))),
                  },
                ],
          );
    if (upper.length || lower.length) {
      out += `piano band {\n  name "" shortName "" key ${keyToken} ink ${bandInk}\n  upper {\n    name "Keys" shortName "Keys"\n`;
      appendMeasures(sliceBars(bars, upper, false), activeTracks.length === 0, false);
      out += `  }\n  lower {\n    name "Bass" shortName "Bass"\n`;
      appendMeasures(sliceBars(bars, lower, false), false, false);
      out += "  }\n}\n\n";
    }
    const authoredDrumNotes = band.find((b) => b.id === "drums")?.notes ?? [];
    const rawDrums =
      (authoredDrumNotes.length ? authoredDrumNotes : null) ??
      (piece.beat?.notes?.length ? piece.beat.notes : null) ??
      (accompanimentChannels(piece).drumNotes.length ? accompanimentChannels(piece).drumNotes : []);
    const gmTok = (m: number) => ([35, 36, 41, 43, 45].includes(m) ? "kick" : [37, 38, 39, 40].includes(m) ? "snare" : [42, 44, 46, 49, 51, 52, 55, 57, 59].includes(m) ? "hat" : null);
    const drumByBar = bars.map((bar) => {
      const map = new Map<number, Set<string>>();
      for (const n of rawDrums) { const tok = n.beat >= bar.start - 1e-4 && n.beat < bar.end - 1e-4 ? gmTok(n.midi) : null; if (tok) { const r = Math.max(0, snap(n.beat - bar.start)); map.set(r, (map.get(r) ?? new Set()).add(tok)); } }
      return map;
    });
    const activeDrumBars = drumByBar.filter((m) => m.size > 0).length;
    if (activeDrumBars > 0 && (mode === "parts" || (drumByBar[0]?.size ?? 0) > 0)) {
      const dLines = bars.map((bar, bIdx) => {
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
        return `    ${toks.join(" ")} ${bIdx === bars.length - 1 ? "bar final" : "|"}`;
      });
      out += `drums drums {\n  name "Drums" shortName "Dr." ink ${bandInk}\n${dLines.join("\n")}\n}\n\n`;
    }
  }
  return { source: out.trimEnd() + "\n", notes };
}

export const pieceToVexTab = (piece: Piece, opts?: PieceToVexTabOptions): string => compilePieceToVexTab(piece, opts).source;

export function applyVexTabToPiece(source: string, basePiece: Piece): { piece: Piece; score: ScoreV2 } {
  const score = parseScore(source), nextMeter = score.meter || basePiece.meter, barBeats = fracBeats(nextMeter || "4/4");
  const tracks: Track[] = basePiece.tracks.map((tr) => {
    const voice = score.parts.find((p) => p.id === tr.id && p.kind === "staff")?.staves[0]?.voices[0];
    if (!voice) return tr;
    const events: ScoreEvent[] = [], words: string[] = [];
    for (const ev of voice.events) {
      if (ev.kind !== "attack" || !ev.heads.length || !("pitch" in ev.heads[0]!)) continue;
      const beat = (ev.bar - 1) * barBeats + fracBeats(ev.at), beats = fracBeats(ev.duration), head = ev.heads[0]!, midi = vexPitchToMidi(head.pitch);
      const prev = events[events.length - 1];
      if (head.marks.some((m) => m.kind === "tie") && prev && prev.midi === midi && Math.abs(prev.beat + prev.beats - beat) < 0.05) { prev.beats = snap(prev.beats + beats); continue; }
      const lyr = ev.marks.find((m) => m.kind === "lyric"), text = lyr && lyr.kind === "lyric" ? lyr.text : "";
      if (text) words.push(lyr && lyr.kind === "lyric" && lyr.hyphen ? `${text}-` : text);
      events.push({ beat: snap(beat), beats: snap(beats), midi, text: text || "la" });
    }
    const phrase = words.join(" ").replace(/-\s+/g, "");
    return { ...tr, events, phrases: phrase ? [phrase] : tr.phrases };
  });
  return { score, piece: { ...basePiece, bpm: score.playback?.tempo ?? basePiece.bpm, ...(nextMeter ? { meter: nextMeter } : {}), beats: Math.max(basePiece.beats, score.measureCount * barBeats), tracks } };
}
