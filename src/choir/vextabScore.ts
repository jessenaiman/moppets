/**
 * Bidirectional Piece <-> VexTab 7 (Grammar v2) compiler.
 *
 * Replaces the 1,789-line procedural `vexScore.ts` blob with declarative VexTab source
 * parsed and engraved natively by `vextab/parse` and `vextab/browser` (`Div`, `renderConductor`,
 * `renderScore`, `renderEdition`, `Player`, `createPlaybackOverlay`).
 */
import { parseScore as rawParseScore, ScoreV2Error, type ScoreV2 } from "vextab/parse";
import { accompanimentChannels, bandFor } from "./band.ts";
import { isPadOnlyText } from "./bubbles.ts";
import { measures } from "./meter.ts";
import type { Chord, KeyName, Piece, ScaleMode, ScoreEvent, Track } from "./music.ts";
import { resolvePerformerIdentity } from "./performer.ts";
import { sungSyllables } from "./plan.ts";
import { studio404Name } from "./studio404.ts";
import { resolveVoiceColorPair } from "./voiceColors.ts";
import type { MoppetVoice } from "./voices.ts";

export { ScoreV2Error, type ScoreV2 };

export function parseScore(source: string): ScoreV2 {
  return rawParseScore(source, { capacity: "large" });
}

const GRID = 0.25; // 16th-note grid in quarter-note beats
const snap = (b: number) => Math.round(b / GRID) * GRID;

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;

const FLAT_KEYS = new Set<string>(["F", "B♭", "Bb", "E♭", "Eb", "A♭", "Ab", "D♭", "Db"]);

/** Map Moppet `KeyName` + `ScaleMode` to a standard VexFlow/VexTab key signature token. */
export function vexKeySignature(key: KeyName, mode: ScaleMode = "major"): { keyToken: string; useFlats: boolean } {
  const semiMap: Record<string, number> = {
    C: 0, "D♭": 1, Db: 1, D: 2, "E♭": 3, Eb: 3, E: 4,
    F: 5, "F♯": 6, "F#": 6, G: 7, "A♭": 8, Ab: 8, A: 9, "B♭": 10, Bb: 10, B: 11,
  };
  const modeShift: Record<ScaleMode, number> = {
    major: 0,
    lydian: 7,
    mixolydian: 5,
    dorian: 10,
    minor: 3,
    aeolian: 3,
    phrygian: 8,
  };
  const relMajor = ((semiMap[key] ?? 0) + (modeShift[mode] ?? 0)) % 12;
  const majorBySemi: Record<number, { token: string; flats: boolean }> = {
    0: { token: "C", flats: false },
    1: { token: "Db", flats: true },
    2: { token: "D", flats: false },
    3: { token: "Eb", flats: true },
    4: { token: "E", flats: false },
    5: { token: "F", flats: true },
    6: { token: "F#", flats: false },
    7: { token: "G", flats: false },
    8: { token: "Ab", flats: true },
    9: { token: "A", flats: false },
    10: { token: "Bb", flats: true },
    11: { token: "B", flats: false },
  };
  const hit = majorBySemi[relMajor] ?? { token: "C", flats: FLAT_KEYS.has(key) };
  return { keyToken: hit.token, useFlats: hit.flats };
}

export function midiToVexPitch(midi: number, useFlats: boolean): string {
  const m = Math.max(24, Math.min(96, Math.round(midi)));
  const names = useFlats ? FLAT_NAMES : SHARP_NAMES;
  const pc = ((m % 12) + 12) % 12;
  const oct = Math.floor(m / 12) - 1;
  return `${names[pc]}${oct}`;
}

export function vexPitchToMidi(pitch: string): number {
  const m = /^([A-Ga-g])([#bn]{0,2})(-?\d+)$/.exec(pitch.trim());
  if (!m) return 60;
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let semi = base[m[1]!.toUpperCase()] ?? 0;
  for (const acc of m[2]!) {
    if (acc === "#") semi += 1;
    else if (acc === "b") semi -= 1;
  }
  const oct = Number(m[3]!);
  return (oct + 1) * 12 + semi;
}

interface DurAtom {
  readonly beats: number;
  readonly code: string; // e.g. ":w", ":h.", ":q", ":8", ":16"
}

const DUR_ATOMS: readonly DurAtom[] = [
  { beats: 4, code: ":w" },
  { beats: 3, code: ":h." },
  { beats: 2, code: ":h" },
  { beats: 1.5, code: ":q." },
  { beats: 1, code: ":q" },
  { beats: 0.75, code: ":8." },
  { beats: 0.5, code: ":8" },
  { beats: 0.25, code: ":16" },
];

function splitDuration(beats: number): DurAtom[] {
  let rem = Math.max(0, snap(beats));
  const out: DurAtom[] = [];
  let guard = 0;
  while (rem >= GRID - 1e-6 && guard++ < 32) {
    const atom = DUR_ATOMS.find((a) => a.beats <= rem + 1e-6) ?? DUR_ATOMS[DUR_ATOMS.length - 1]!;
    out.push(atom);
    rem = snap(rem - atom.beats);
  }
  return out;
}

function escapeQuoted(text: string): string {
  return text.replace(/\\/g, "").replace(/"/g, "'").replace(/\s+/g, " ").trim();
}

interface ResolvedSyllable {
  readonly text: string;
  readonly hyphen: boolean;
  readonly melisma: boolean;
}

function trackSyllables(track: Track, lang: Piece["lang"] = "en"): ResolvedSyllable[] {
  const byLine = new Map<number, ScoreEvent[]>();
  for (const ev of track.events) {
    if (ev.line === undefined) continue;
    const arr = byLine.get(ev.line) ?? [];
    arr.push(ev);
    byLine.set(ev.line, arr);
  }
  const resolved = new Map<ScoreEvent, ResolvedSyllable>();
  for (const [lineIdx, evs] of byLine) {
    const phrase = track.phrases?.[lineIdx] ?? track.lines?.[lineIdx] ?? "";
    const syls = phrase ? sungSyllables(phrase, lang) : [];
    evs.forEach((ev, i) => {
      const s = syls[i];
      const raw = (s?.text || ev.text || "").trim();
      const nextWordContinues = Boolean(s && !s.wordEnd && syls[i + 1] && !syls[i + 1]!.melisma);
      resolved.set(ev, {
        text: raw,
        hyphen: nextWordContinues,
        melisma: Boolean(s?.melisma || raw === "~" || raw === "-"),
      });
    });
  }
  return track.events.map((ev) => {
    const hit = resolved.get(ev);
    if (hit) return hit;
    const raw = (ev.text || "").trim();
    return { text: isPadOnlyText(raw) ? "" : raw, hyphen: false, melisma: raw === "~" || raw === "-" };
  });
}

interface BarNoteSlice {
  readonly relStart: number;
  readonly relEnd: number;
  readonly midis: number[];
  readonly startsFromPrevBar: boolean;
  readonly lyric?: ResolvedSyllable;
  readonly cueLabel?: string;
  readonly ink?: string;
}

function renderPitchedVoiceMeasures(
  bars: readonly { start: number; end: number; signature?: string; printMeter?: boolean; rehearsal?: string }[],
  slicesByBar: readonly (readonly BarNoteSlice[])[],
  chordsByBar: readonly (readonly Chord[])[],
  useFlats: boolean,
  includeMarksAndChords: boolean,
  chordInk?: string,
): string {
  // Locate the last slice in the entire voice that carries a visible lyric so `hyphen` never dangles at EOF
  let lastLyricKey = "";
  for (let b = 0; b < slicesByBar.length; b++) {
    const sls = slicesByBar[b] ?? [];
    for (let s = 0; s < sls.length; s++) {
      const lyr = sls[s]!.lyric;
      if (lyr && lyr.text && !lyr.melisma && escapeQuoted(lyr.text).length > 0) {
        lastLyricKey = `${b}:${s}`;
      }
    }
  }

  const lines: string[] = [];
  let prevAttackPitches = new Set<string>();
  const fmtSym = (sym: string) => (chordInk ? `symbol "${sym}" ink ${chordInk}` : `symbol "${sym}"`);

  for (let bIdx = 0; bIdx < bars.length; bIdx++) {
    const bar = bars[bIdx]!;
    const barLen = snap(bar.end - bar.start);
    const slices = slicesByBar[bIdx] ?? [];
    const barChords = includeMarksAndChords ? (chordsByBar[bIdx] ?? []) : [];
    const tokens: string[] = [];
    if (bar.printMeter && bar.signature) {
      tokens.push(`meter ${bar.signature}`);
    }
    if (includeMarksAndChords && bar.rehearsal) {
      tokens.push(`mark "${escapeQuoted(bar.rehearsal)}"`);
    }

    const chordAt = (relBeat: number): string | undefined => {
      const c = barChords.find((ch) => Math.abs(snap(ch.beat - bar.start) - relBeat) < GRID * 0.6);
      return c?.name ? escapeQuoted(c.name) : undefined;
    };

    let cursor = 0;
    let lastDur = "";
    const emitRest = (fromRel: number, durBeats: number) => {
      let at = fromRel;
      for (const atom of splitDuration(durBeats)) {
        if (atom.code !== lastDur) {
          tokens.push(atom.code);
          lastDur = atom.code;
        }
        const sym = chordAt(at);
        tokens.push(sym ? `rest[${fmtSym(sym)}]` : "rest");
        at = snap(at + atom.beats);
        prevAttackPitches = new Set();
      }
    };

    slices.forEach((sl, sIdx) => {
      if (sl.relStart > cursor + 1e-6) {
        emitRest(cursor, sl.relStart - cursor);
        cursor = sl.relStart;
      }
      const atoms = splitDuration(sl.relEnd - sl.relStart);
      if (!atoms.length) return;
      const pitches = [...new Set(sl.midis)].sort((a, b) => a - b).map((m) => midiToVexPitch(m, useFlats));

      atoms.forEach((atom, aIdx) => {
        if (atom.code !== lastDur) {
          tokens.push(atom.code);
          lastDur = atom.code;
        }
        const attrs: string[] = [];
        const isFirst = aIdx === 0;
        // VexTab 7 `[tie]` attaches to the DESTINATION head and ties from the immediately preceding matching pitch!
        const shouldTiePitch = (p: string) =>
          (aIdx > 0 || sl.startsFromPrevBar) && prevAttackPitches.has(p);

        const pitchExpr =
          pitches.length === 1
            ? pitches[0]!
            : `(${pitches.map((p) => (shouldTiePitch(p) ? `${p}[tie]` : p)).join(" ")})`;
        if (pitches.length === 1 && shouldTiePitch(pitches[0]!)) {
          attrs.push("tie");
        }
        if (sl.ink) {
          attrs.push(`ink ${sl.ink}`);
        }
        if (isFirst && sl.cueLabel) {
          attrs.push(
            sl.ink
              ? `label "${escapeQuoted(sl.cueLabel)}" above style bold ink ${sl.ink}`
              : `label "${escapeQuoted(sl.cueLabel)}" above style bold`,
          );
        }
        const sym = chordAt(snap(cursor));
        if (sym) attrs.push(fmtSym(sym));
        const cleanLyric = isFirst && sl.lyric && sl.lyric.text && !sl.lyric.melisma ? escapeQuoted(sl.lyric.text) : "";
        if (cleanLyric.length > 0) {
          let lyr = `lyric "${cleanLyric}"`;
          const isFinalLyric = `${bIdx}:${sIdx}` === lastLyricKey;
          if (sl.lyric!.hyphen && !isFinalLyric) lyr += " hyphen";
          else if (atoms.length > 1) lyr += ` extend=${atoms.length - 1}`;
          attrs.push(lyr);
        }
        tokens.push(attrs.length ? `${pitchExpr}[${attrs.join(", ")}]` : pitchExpr);
        prevAttackPitches = new Set(pitches);
        cursor = snap(cursor + atom.beats);
      });
    });

    if (barLen > cursor + 1e-6) {
      emitRest(cursor, barLen - cursor);
    }
    const barEnd = bIdx === bars.length - 1 ? "bar final" : "|";
    lines.push(`    ${tokens.join(" ")} ${barEnd}`);
  }
  return lines.join("\n");
}

function sliceEventsIntoBars(
  bars: readonly { start: number; end: number }[],
  items: readonly {
    beat: number;
    beats: number;
    midi: number;
    lyric?: ResolvedSyllable;
    singerName?: string;
    ink?: string;
  }[],
  addSingerCues: boolean,
): BarNoteSlice[][] {
  let prevSinger = "";
  return bars.map((bar) => {
    const barLen = snap(bar.end - bar.start);
    const active = items
      .filter((it) => snap(it.beat + it.beats) > bar.start + 1e-6 && snap(it.beat) < bar.end - 1e-6)
      .sort((a, b) => a.beat - b.beat || b.midi - a.midi);

    // Group homorhythmic notes; trim overlaps cleanly to next attack so every measure sums strictly to meter
    const byStart = new Map<number, typeof active>();
    for (const it of active) {
      const relS = Math.max(0, snap(it.beat - bar.start));
      const group = byStart.get(relS) ?? [];
      group.push(it);
      byStart.set(relS, group);
    }
    const starts = [...byStart.keys()].sort((a, b) => a - b);
    const slices: BarNoteSlice[] = [];
    starts.forEach((relS, idx) => {
      const group = byStart.get(relS)!;
      const nextStart = idx + 1 < starts.length ? starts[idx + 1]! : barLen;
      const rawEnd = Math.max(...group.map((g) => Math.min(barLen, snap(g.beat + g.beats - bar.start))));
      const relE = Math.max(relS + GRID, Math.min(nextStart, rawEnd));
      if (relE <= relS + 1e-6 || relS >= barLen - 1e-6) return;
      const primary = group.find((g) => g.lyric?.text && !g.lyric.melisma) ?? group[0]!;
      const startsInBar = snap(primary.beat) >= bar.start - 1e-6;
      const startsFromPrevBar = relS < 1e-6 && group.some((g) => snap(g.beat) < bar.start - 1e-6);
      let cueLabel: string | undefined;
      if (addSingerCues && startsInBar && primary.singerName && primary.singerName !== prevSinger) {
        cueLabel = primary.singerName;
        prevSinger = primary.singerName;
      }
      slices.push({
        relStart: relS,
        relEnd: relE,
        midis: group.map((g) => g.midi),
        startsFromPrevBar,
        lyric: startsInBar ? primary.lyric : undefined,
        cueLabel,
        ink: primary.ink,
      });
    });
    return slices;
  });
}

function gmToDrumToken(midi: number): "kick" | "snare" | "hat" | null {
  if (midi === 35 || midi === 36 || midi === 41 || midi === 43 || midi === 45) return "kick";
  if (midi === 37 || midi === 38 || midi === 39 || midi === 40) return "snare";
  if (midi === 42 || midi === 44 || midi === 46 || midi === 49 || midi === 51 || midi === 52 || midi === 55 || midi === 57 || midi === 59) return "hat";
  return null;
}

export interface PieceToVexTabOptions {
  readonly voices?: readonly MoppetVoice[];
  readonly studio404?: boolean;
  readonly includeBand?: boolean;
  readonly surface?: "paper" | "dark";
  readonly scale?: number;
  /** `"conductor"` builds the concise vocal-conductor score; `"parts"` emits every individual singer + band part for Open Staves or part extraction. */
  readonly mode?: "conductor" | "parts";
}

export interface VexTabPartOption {
  readonly id: string;
  readonly label: string;
  readonly kind: "conductor" | "singer" | "band" | "drums";
}

export function listVexTabParts(piece: Piece, voices: readonly MoppetVoice[], studio404 = true): VexTabPartOption[] {
  const out: VexTabPartOption[] = [{ id: "conductor", label: "Conductor", kind: "conductor" }];
  for (const tr of piece.tracks) {
    if (!tr.events.length) continue;
    const v = voices.find((x) => x.id === tr.id);
    const label = v
      ? resolvePerformerIdentity(v, studio404, piece.title).name
      : studio404
        ? studio404Name(tr.id, tr.id)
        : tr.id;
    out.push({ id: tr.id, label, kind: "singer" });
  }
  const band = bandFor(piece);
  if (band.some((b) => b.id !== "drums" && b.notes.length > 0)) {
    out.push({ id: "band", label: "Piano / Bass", kind: "band" });
  }
  const hasDrums =
    (piece.beat?.notes?.length ?? 0) > 0 ||
    band.some((b) => b.id === "drums" && b.notes.length > 0) ||
    accompanimentChannels(piece).drumNotes.length > 0;
  if (hasDrums) {
    out.push({ id: "drums", label: "Drums", kind: "drums" });
  }
  return out;
}

/** Compile any Moppet `Piece` to idiomatic VexTab 7 (Grammar v2) source text. */
export function pieceToVexTab(piece: Piece, opts: PieceToVexTabOptions = {}): string {
  const studio404 = opts.studio404 ?? true;
  const includeBand = opts.includeBand ?? true;
  const mode = opts.mode ?? "conductor";
  const isDark = opts.surface === "dark";
  const staffBaseInk = isDark ? "#E6DEC8" : "#261F18";
  const bandInk = isDark ? "#9E9484" : "#6B6052";
  const chordInk = isDark ? "#E8B866" : "#8A5212";
  const meter = piece.meter?.trim() || "4/4";
  const bpm = Math.max(40, Math.round(piece.bpm || 108));
  const { keyToken, useFlats } = vexKeySignature(piece.key, piece.mode);

  const rawBars = measures(piece);
  const meterBeats = fractionToBeats(meter);
  const nonEmptyBars = rawBars.filter((b) => snap(b.end - b.start) >= GRID);
  const sectionByBar = new Map<number, string>();
  for (const sec of piece.sections ?? []) {
    const idx = nonEmptyBars.findIndex((b) => sec.beat >= b.start - 1e-4 && sec.beat < b.end - 1e-4);
    if (idx >= 0 && !sectionByBar.has(idx)) sectionByBar.set(idx, sec.name.trim());
  }
  const bars = (nonEmptyBars.length ? nonEmptyBars : [{ start: 0, end: meterBeats, signature: meter, printMeter: true }]).map((b, i) => {
    const start = snap(b.start);
    const sigBeats = fractionToBeats(b.signature || meter);
    // Complete full written bars (e.g. trailing half-bar breath padded with rest) so VexTab bar-length checks hold
    const end = Math.max(start + sigBeats, snap(b.end));
    return {
      start,
      end,
      signature: b.signature || meter,
      printMeter: i > 0 && Boolean(b.printMeter),
      rehearsal: sectionByBar.get(i),
    };
  });
  const chordsByBar = bars.map((b) =>
    (piece.chords ?? []).filter((c) => c.beat >= b.start - 1e-4 && c.beat < b.end - 1e-4),
  );

  const scale = Number((opts.scale ?? 0.78).toFixed(2));
  const header = [
    "layout {",
    "  spacing optical",
    `  scale ${scale}`,
    "  firstSystemIndent 22",
    "  rowGap 20",
    "  heading {",
    "    align center",
    `    title "${escapeQuoted(piece.title)}"`,
    `    tempo "${escapeQuoted(`${piece.key} ${piece.mode} · ${bpm} BPM`)}"`,
    `    composer "Studio 404"`,
    "  }",
    "}",
    `meter ${meter}`,
    "measureNumbers on",
    `play { tempo ${bpm} performer human }`,
    "edition { paper Letter compressRests on }",
  ];

  const blocks: string[] = [header.join("\n")];

  const activeTracks = piece.tracks.filter((t) => t.events.length > 0);
  const singerInfo = (id: string, fallbackIndex: number) => {
    const v = opts.voices?.find((x) => x.id === id);
    const ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : null;
    const name = ident ? ident.name : studio404 ? studio404Name(id, id) : id;
    const pair = resolveVoiceColorPair(ident?.artKey ?? id, fallbackIndex, ident?.color);
    return {
      name,
      ink: isDark ? pair.stage : pair.paper,
    };
  };

  if (mode === "parts" || activeTracks.length <= 2) {
    activeTracks.forEach((tr, tIdx) => {
      const syls = trackSyllables(tr, piece.lang);
      const meanMidi = tr.events.reduce((s, e) => s + e.midi, 0) / Math.max(1, tr.events.length);
      const clef = meanMidi < 57 ? "bass" : "treble";
      const info = singerInfo(tr.id, tIdx);
      const name = escapeQuoted(info.name);
      const short = escapeQuoted(info.name.slice(0, 3) + ".");
      const items = tr.events
        .filter((ev) => ev.line !== undefined || !isPadOnlyText(ev.text))
        .map((ev) => ({
          beat: ev.beat,
          beats: ev.beats,
          midi: ev.midi,
          lyric: syls[tr.events.indexOf(ev)],
        }));
      const sourceItems =
        items.length > 0
          ? items
          : tr.events.map((ev, i) => ({
              beat: ev.beat,
              beats: ev.beats,
              midi: ev.midi,
              lyric: syls[i],
            }));
      const slices = sliceEventsIntoBars(bars, sourceItems, false);
      const body = renderPitchedVoiceMeasures(bars, slices, chordsByBar, useFlats, tIdx === 0, chordInk);
      blocks.push(
        `staff ${tr.id} {\n  name "${name}" shortName "${short}" clef ${clef} key ${keyToken} ink ${info.ink}\n${body}\n}`,
      );
    });
  } else {
    // Concise Musical-Theater Conductor Vocal Reduction with per-character Studio 404 ink colors
    const lexicalItems: {
      beat: number;
      beats: number;
      midi: number;
      lyric?: ResolvedSyllable;
      singerName: string;
      ink: string;
    }[] = [];
    activeTracks.forEach((tr, tIdx) => {
      const syls = trackSyllables(tr, piece.lang);
      const info = singerInfo(tr.id, tIdx);
      tr.events.forEach((ev, idx) => {
        if (ev.line === undefined && isPadOnlyText(ev.text)) return;
        lexicalItems.push({
          beat: ev.beat,
          beats: ev.beats,
          midi: ev.midi,
          lyric: syls[idx],
          singerName: info.name,
          ink: info.ink,
        });
      });
    });
    const trebleItems = lexicalItems.filter((it) => it.midi >= 55);
    const bassItems = lexicalItems.filter((it) => it.midi < 55);
    const splitVocalStaves =
      trebleItems.length >= 4 && bassItems.length >= Math.max(8, Math.floor(lexicalItems.length * 0.28));

    if (splitVocalStaves) {
      const upperSlices = sliceEventsIntoBars(bars, trebleItems, true);
      const lowerSlices = sliceEventsIntoBars(bars, bassItems, true);
      blocks.push(
        [
          `piano vocals {`,
          `  name "" shortName "" key ${keyToken} ink ${staffBaseInk}`,
          `  upper {`,
          `    name "Voc." shortName "Voc."`,
          renderPitchedVoiceMeasures(bars, upperSlices, chordsByBar, useFlats, true, chordInk),
          `  }`,
          `  lower {`,
          `    name "Bass" shortName "B.V."`,
          renderPitchedVoiceMeasures(bars, lowerSlices, chordsByBar, useFlats, false, chordInk),
          `  }`,
          `}`,
        ].join("\n"),
      );
    } else {
      const allItems =
        lexicalItems.length > 0
          ? lexicalItems
          : activeTracks.flatMap((tr, tIdx) => {
              const info = singerInfo(tr.id, tIdx);
              return tr.events.map((ev) => ({
                beat: ev.beat,
                beats: ev.beats,
                midi: ev.midi,
                singerName: info.name,
                ink: info.ink,
              }));
            });
      const meanMidi = allItems.reduce((s, e) => s + e.midi, 0) / Math.max(1, allItems.length);
      const clef = meanMidi < 55 ? "bass" : "treble";
      const slices = sliceEventsIntoBars(bars, allItems, activeTracks.length > 1);
      blocks.push(
        `staff vocals {\n  name "Vocals" shortName "Voc." clef ${clef} key ${keyToken} ink ${staffBaseInk}\n${renderPitchedVoiceMeasures(bars, slices, chordsByBar, useFlats, true, chordInk)}\n}`,
      );
    }
  }

  if (includeBand) {
    const bandParts = bandFor(piece);
    const upperNotes = bandParts
      .filter((b) => b.id !== "drums" && b.id !== "bass")
      .flatMap((b) => b.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi })));
    const lowerNotes = bandParts
      .filter((b) => b.id === "bass")
      .flatMap((b) => b.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi })));

    if (upperNotes.length > 0 || lowerNotes.length > 0) {
      const upperSlices = sliceEventsIntoBars(bars, upperNotes, false);
      const lowerSlices = sliceEventsIntoBars(bars, lowerNotes, false);
      blocks.push(
        [
          `piano band {`,
          `  name "" shortName "" key ${keyToken} ink ${bandInk}`,
          `  upper {`,
          `    name "Keys" shortName "Keys"`,
          renderPitchedVoiceMeasures(bars, upperSlices, chordsByBar, useFlats, activeTracks.length === 0, chordInk),
          `  }`,
          `  lower {`,
          `    name "Bass" shortName "Bass"`,
          renderPitchedVoiceMeasures(bars, lowerSlices, chordsByBar, useFlats, false, chordInk),
          `  }`,
          `}`,
        ].join("\n"),
      );
    }

    const authoredDrumNotes =
      (piece.beat?.notes?.length ? piece.beat.notes : null) ??
      (accompanimentChannels(piece).drumNotes.length ? accompanimentChannels(piece).drumNotes : null);
    const rawDrumNotes =
      authoredDrumNotes ??
      (mode === "parts" ? (bandParts.find((b) => b.id === "drums")?.notes ?? []) : []);

    const drumByBar = bars.map((bar) => {
      const map = new Map<number, Set<"kick" | "snare" | "hat">>();
      for (const n of rawDrumNotes) {
        if (n.beat < bar.start - 1e-4 || n.beat >= bar.end - 1e-4) continue;
        const tok = gmToDrumToken(n.midi);
        if (!tok) continue;
        const rel = Math.max(0, snap(n.beat - bar.start));
        const set = map.get(rel) ?? new Set();
        set.add(tok);
        map.set(rel, set);
      }
      return map;
    });
    const activeDrumBars = drumByBar.filter((m) => m.size > 0).length;
    const firstSystemHasDrums = drumByBar.slice(0, 4).some((m) => m.size > 0);
    // Avoid drawing dead empty 5-line Drums staves across silent opening systems in Conductor view
    if (activeDrumBars > 0 && (mode === "parts" || firstSystemHasDrums || activeDrumBars >= Math.ceil(bars.length * 0.5))) {
      const dLines = bars.map((bar, bIdx) => {
        const barLen = snap(bar.end - bar.start);
        const hits = drumByBar[bIdx]!;
        const starts = [...hits.keys()].sort((a, b) => a - b);
        const tokens: string[] = [];
        if (bar.printMeter && bar.signature) tokens.push(`meter ${bar.signature}`);
        let cursor = 0;
        let lastDur = "";
        const emitRest = (dur: number) => {
          for (const atom of splitDuration(dur)) {
            if (atom.code !== lastDur) {
              tokens.push(atom.code);
              lastDur = atom.code;
            }
            tokens.push("rest");
          }
        };
        starts.forEach((relS, idx) => {
          if (relS > cursor + 1e-6) {
            emitRest(relS - cursor);
            cursor = relS;
          }
          const nextS = idx + 1 < starts.length ? starts[idx + 1]! : barLen;
          const dur = Math.min(1, nextS - relS);
          const atoms = splitDuration(dur);
          const instruments = [...hits.get(relS)!];
          const expr = instruments.length === 1 ? instruments[0]! : `(${instruments.join(" ")})`;
          atoms.forEach((atom, aIdx) => {
            if (atom.code !== lastDur) {
              tokens.push(atom.code);
              lastDur = atom.code;
            }
            tokens.push(aIdx === 0 ? expr : "rest");
            cursor = snap(cursor + atom.beats);
          });
        });
        if (barLen > cursor + 1e-6) emitRest(barLen - cursor);
        return `    ${tokens.join(" ")} ${bIdx === bars.length - 1 ? "bar final" : "|"}`;
      });
      blocks.push(`drums drums {\n  name "Drums" shortName "Dr." ink ${bandInk}\n${dLines.join("\n")}\n}`);
    }
  }

  return blocks.join("\n\n") + "\n";
}

function fractionToBeats(frac: string): number {
  const [n, d] = frac.split("/").map(Number);
  if (!Number.isFinite(n) || !Number.isFinite(d) || !d) return 1;
  return (n! * 4) / d!;
}

/** Apply live-edited VexTab Grammar v2 source back onto a Moppet `Piece` so CHIMERA sings the edits immediately. */
export function applyVexTabToPiece(source: string, basePiece: Piece): { piece: Piece; score: ScoreV2 } {
  const score = parseScore(source);
  const nextBpm = score.playback?.tempo ?? basePiece.bpm;
  const nextMeter = score.meter || basePiece.meter;
  const barBeats = fractionToBeats(nextMeter || "4/4");

  const updatedTracks: Track[] = basePiece.tracks.map((tr) => {
    const part = score.parts.find((p) => p.id === tr.id);
    if (!part || part.kind !== "staff") return tr;
    const voice = part.staves[0]?.voices[0];
    if (!voice) return tr;

    const events: ScoreEvent[] = [];
    const words: string[] = [];

    for (const ev of voice.events) {
      const beat = (ev.bar - 1) * barBeats + fractionToBeats(ev.at);
      const beats = fractionToBeats(ev.duration);
      if (ev.kind !== "attack" || !ev.heads.length) {
        continue;
      }
      const head = ev.heads[0]!;
      if (!("pitch" in head)) continue;
      const midi = vexPitchToMidi(head.pitch);
      const hasTie = head.marks.some((m) => m.kind === "tie");
      const lyricMark = ev.marks.find((m) => m.kind === "lyric");
      const prev = events[events.length - 1];

      if (hasTie && prev && prev.midi === midi && Math.abs(prev.beat + prev.beats - beat) < 0.05) {
        prev.beats = snap(prev.beats + beats);
        continue;
      }

      const lyrText = lyricMark && lyricMark.kind === "lyric" ? lyricMark.text : "";
      if (lyrText) {
        words.push(lyricMark && lyricMark.kind === "lyric" && lyricMark.hyphen ? `${lyrText}-` : lyrText);
      }
      events.push({
        beat: snap(beat),
        beats: snap(beats),
        midi,
        text: lyrText || "la",
      });
    }

    const joinedPhrase = words.join(" ").replace(/-\s+/g, "");
    return {
      ...tr,
      events,
      phrases: joinedPhrase ? [joinedPhrase] : tr.phrases,
    };
  });

  return {
    score,
    piece: {
      ...basePiece,
      bpm: nextBpm,
      ...(nextMeter ? { meter: nextMeter } : {}),
      beats: Math.max(basePiece.beats, score.measureCount * barBeats),
      tracks: updatedTracks,
    },
  };
}
