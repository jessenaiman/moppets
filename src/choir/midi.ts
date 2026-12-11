import type { MeterChange } from "./meter";
/** Multitrack standard MIDI export/import of a choir score with CHIMERA expression, `fitLine`, and multilingual FF 05 lyrics. */
import { fitLine } from "@chimera/song/fit.ts";
import { call, chimeraReady } from "@chimera/wasm/chimera.ts";
import type { BeatStep, Lang, Syllable } from "@chimera/wasm/types.ts";
import type { BeatNote, MidiExpression, Piece, ScoreEvent, Track } from "./musicTypes.ts";
import { authoredBandParts, BAND_SETUP, BEAT_GM, HUM_DOWN, HUM_FROM, type BandId, type BandPart } from "./band.ts";

export const PPQ = 480;
const DEFAULT_BASS_NOTE = 40;
const BAND_TRACK_RE = /^band (bass|guitar|keys|arp|drums|xylophone)$/i;
const LEGACY_TRACK_ID: Readonly<Record<string, string>> = {
  vee: "neon",
  scribe: "cue",
  pip: "watt",
  tracking: "tracker",
  leadsinger: "neon",
};
const normTrackId = (raw: string, lower = false) => {
  const clean = lower ? raw.trim().toLowerCase() : raw.trim();
  return LEGACY_TRACK_ID[clean] ?? clean;
};
const addedLyricsMarker = "CHIMERA additional vocal notes";

function variable(n: number): number[] {
  const bytes = [n & 127];
  while ((n >>= 7)) bytes.unshift((n & 127) | 128);
  return bytes;
}

/** Give staff-entered syllables lyric phrases too, so captions and stage cues follow the new notes. */
export function withAddedLyrics(track: Track): Track {
  const words = [...(track.phrases ?? [])];
  const events = track.events.map((e) => {
    if (!e.added) return e;
    let line = words.indexOf(e.text);
    if (line < 0) line = words.push(e.text) - 1;
    return { ...e, line };
  });
  return { ...track, events, phrases: words };
}

/** Format 1: a tempo track, then one track per singer (one channel each). */
export function midiBytes(piece: Piece): Uint8Array {
  const encoder = new TextEncoder();
  const chunk = (tag: string, b: number[]) => [
    ...encoder.encode(tag),
    (b.length >>> 24) & 255,
    (b.length >>> 16) & 255,
    (b.length >>> 8) & 255,
    b.length & 255,
    ...b,
  ];
  const tempo = Math.round(60000000 / piece.bpm);
  const conductor = [0, 255, 81, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255];
  let lastTick = 0;
  for (const change of [{ beat: 0, signature: piece.meter ?? "4/4" }, ...(piece.meterChanges ?? [])]) {
    const [count, unit] = change.signature.split("/").map(Number),
      tick = Math.round(change.beat * PPQ);
    conductor.push(
      ...variable(tick - lastTick),
      255,
      88,
      4,
      count,
      Math.log2(unit),
      unit === 8 && count >= 6 && count % 3 === 0 ? 36 : 24,
      8,
    );
    lastTick = tick;
  }
  const tracks = [chunk("MTrk", [...conductor, 0, 255, 47, 0])];
  const SINGER_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 15];
  const beatNotes = ((): BeatNote[] => {
    if (piece.beat?.notes?.length) return piece.beat.notes;
    if (!piece.beat?.text) return [];
    if (chimeraReady()) {
      const steps = call<(BeatStep | null)[]>("parseBeat", { text: piece.beat.text });
      const notes: BeatNote[] = [];
      const stepLength = piece.bpm / Math.max(40, Math.min(240, piece.bpm)) / 4;
      for (let i = 0; steps.length && i * stepLength < piece.beats; i++) {
        const step = steps[i % steps.length];
        if (!step) continue;
        const beat = (i + (i % 2 ? Math.max(0, Math.min(0.6, piece.beat.swing)) * 0.5 : 0)) * stepLength;
        if (beat >= piece.beats) break;
        let length = 1;
        while (length < steps.length && !steps[(i + length) % steps.length]) length++;
        const midi =
          step.id === "m"
            ? step.note !== undefined
              ? step.note >= HUM_FROM
                ? step.note
                : step.note + HUM_DOWN
              : DEFAULT_BASS_NOTE + HUM_DOWN
            : (BEAT_GM[step.id] ?? 39);
        notes.push({
          beat,
          beats: Math.min(length * stepLength, piece.beats - beat),
          id: step.id,
          midi,
          vel: Math.max(1, Math.min(127, Math.round((step.accent ?? 1) * 100))),
        });
      }
      return notes;
    }
    const tokens = piece.beat.text
      .replace(/\([^)]*\)/g, "")
      .replace(/\|/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!tokens.length) return [];
    const swing = piece.beat.swing ?? 0;
    const stepsTotal = Math.ceil(piece.beats * 4);
    const out: BeatNote[] = [];
    for (let s = 0; s < stepsTotal; s++) {
      const tok = tokens[s % tokens.length]!;
      const gm = BEAT_GM[tok];
      if (!gm) continue;
      const beat = s * 0.25 + (s % 2 === 1 ? swing * 0.125 : 0);
      out.push({ id: tok, beat, beats: 0.2, midi: gm, vel: 92 });
    }
    return out;
  })();
  // Singers on dedicated vocal MIDI channels (0..8, 15) with standard FF 05 lyrics, GM Ch 10 drums (9), and band on 10..14
  const parts: {
    name: string;
    channel: number;
    program?: number;
    hasAdded?: boolean;
    expression?: MidiExpression;
    notes: { beat: number; beats: number; midi: number; vel: number; lyric?: string }[];
  }[] = [
    ...piece.tracks.map((t, i) => ({
      name: t.id,
      channel: t.channel ?? SINGER_CHANNELS[i % SINGER_CHANNELS.length]!,
      program: t.program ?? 52,
      hasAdded: t.events.some((e) => e.added),
      expression: t.midiExpression,
      notes: t.events.map((e) => ({ ...e, vel: e.vel ?? 85, lyric: e.text || undefined })),
    })),
    ...[...new Set(beatNotes.map((n) => n.id))].map((id) => ({
      name: "beatbox " + id,
      channel: 9,
      notes: beatNotes
        .filter((n) => n.id === id)
        .map((n) => ({
          ...n,
          midi: id === "m" ? (n.midi >= HUM_FROM ? n.midi : n.midi + HUM_DOWN) : (BEAT_GM[id] ?? n.midi),
          vel: n.vel ?? 100,
        })),
    })),
    ...authoredBandParts(piece).map((b) => ({
      name: `band ${b.id}`,
      channel: b.channel,
      program: b.id === "drums" ? undefined : b.program,
      notes: b.notes,
    })),
  ];
  parts.forEach((track) => {
    const i = track.channel & 15;
    const events: { tick: number; order: number; data: number[] }[] = [];
    for (const e of track.notes) {
      if (e.lyric) {
        const word = encoder.encode(e.lyric);
        events.push({ tick: Math.round(e.beat * PPQ), order: 1, data: [0xff, 5, ...variable(word.length), ...word] });
      }
      events.push(
        { tick: Math.round(e.beat * PPQ), order: 2, data: [0x90 + i, e.midi, Math.max(1, Math.min(127, Math.round(e.vel)))] },
        { tick: Math.round((e.beat + e.beats) * PPQ), order: 0, data: [0x80 + i, e.midi, 0] },
      );
    }
    for (const b of track.expression?.bends ?? []) {
      const raw = Math.max(0, Math.min(16383, Math.round((b.value + 1) * 8192)));
      events.push({ tick: Math.round(b.beat * PPQ), order: 3, data: [0xe0 + i, raw & 0x7f, (raw >> 7) & 0x7f] });
    }
    for (const pr of track.expression?.pressures ?? []) {
      const val = Math.max(0, Math.min(127, Math.round(pr.value * 127)));
      if (pr.note !== undefined) {
        events.push({ tick: Math.round(pr.beat * PPQ), order: 3, data: [0xa0 + i, pr.note & 0x7f, val] });
      } else {
        events.push({ tick: Math.round(pr.beat * PPQ), order: 3, data: [0xd0 + i, val] });
      }
    }
    for (const sl of track.expression?.slides ?? []) {
      const val = Math.max(0, Math.min(127, Math.round(sl.value * 127)));
      events.push({ tick: Math.round(sl.beat * PPQ), order: 3, data: [0xb0 + i, 74, val] });
    }
    // note-offs (order 0) sort before lyrics (1) and note-ons (2) at the same tick, so repeated pitches re-strike
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    let tick = 0;
    const name = encoder.encode(track.name);
    const body = [0, 255, 3, name.length, ...name, ...(track.program !== undefined ? [0, 0xc0 + i, track.program] : [])];
    if (track.hasAdded) {
      const marker = encoder.encode(addedLyricsMarker);
      body.push(0, 0xff, 1, ...variable(marker.length), ...marker);
    }
    for (const e of events) {
      body.push(...variable(e.tick - tick), ...e.data);
      tick = e.tick;
    }
    body.push(0, 255, 47, 0);
    tracks.push(chunk("MTrk", body));
  });
  return new Uint8Array([...encoder.encode("MThd"), 0, 0, 0, 6, 0, 1, 0, tracks.length, 1, 224, ...tracks.flat()]);
}

/** One track of a standard MIDI file: its name, notes, and optional MIDI expression, in beats. */
export interface MidiTrackIn {
  name: string;
  channel?: number;
  program?: number;
  hasAddedMarker?: boolean;
  expression?: MidiExpression;
  notes: { beat: number; beats: number; midi: number; vel?: number; lyric?: string }[];
}

/** Read a standard MIDI file (format 0 or 1): each track's notes, expression, and the first tempo. */
export function parseMidi(bytes: Uint8Array): { bpm: number | null; tracks: MidiTrackIn[]; meters?: MeterChange[] } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag(0) !== "MThd") throw new Error("Not a MIDI file");
  const division = v.getUint16(12);
  if (!division) throw new Error("MIDI file has no ticks per beat");
  if (division & 0x8000) throw new Error("MIDI timed in SMPTE frames isn't supported; export it in beats");
  let at = 8 + v.getUint32(4),
    bpm: number | null = null;
  const tracks: MidiTrackIn[] = [];
  const signatures = new Map<number, string>();
  const decoder = new TextDecoder();
  while (at + 8 <= bytes.length) {
    const len = v.getUint32(at + 4),
      end = at + 8 + len;
    if (end > bytes.length) throw new Error("Truncated MIDI track");
    if (tag(at) !== "MTrk") {
      at = end;
      continue;
    }
    let p = at + 8,
      tick = 0,
      status = 0,
      name = "";
    let channel: number | undefined, program: number | undefined;
    const open = new Map<number, number[]>(),
      notes: MidiTrackIn["notes"] = [];
    const lyrics = new Map<number, string>();
    const bends: NonNullable<MidiExpression["bends"]> = [];
    const pressures: NonNullable<MidiExpression["pressures"]> = [];
    const slides: NonNullable<MidiExpression["slides"]> = [];
    let addedLyrics = false;
    const varlen = () => {
      let n = 0,
        b: number;
      do ((b = bytes[p++]), (n = (n << 7) | (b & 127)));
      while (b & 128);
      return n;
    };
    while (p < end) {
      tick += varlen();
      let s = bytes[p];
      if (s & 128) p++;
      else s = status; // running status
      if (s === 0xff) {
        const type = bytes[p++],
          n = varlen();
        if (type === 0x58 && n === 4 && bytes[p] > 0 && bytes[p + 1] <= 5)
          signatures.set(tick / division, bytes[p] + "/" + 2 ** bytes[p + 1]);
        if (type === 1 && decoder.decode(bytes.subarray(p, p + n)) === addedLyricsMarker) addedLyrics = true;
        if (type === 5) lyrics.set(tick, decoder.decode(bytes.subarray(p, p + n)));
        if (type === 3 && !name) name = decoder.decode(bytes.subarray(p, p + n));
        if (type === 0x51 && n === 3) {
          const micros = (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2];
          if (!micros) throw new Error("Invalid MIDI tempo");
          const next = 60000000 / micros;
          if (tick && next !== (bpm ?? 120))
            throw new Error("This rehearsal supports one conductor tempo per song. Export a constant-tempo MIDI file.");
          bpm = next;
        }
        p += n;
        continue;
      }
      if (s === 0xf0 || s === 0xf7) {
        const size = varlen();
        p += size;
        continue;
      }
      status = s;
      const kind = s & 0xf0,
        a = bytes[p++],
        b = kind === 0xc0 || kind === 0xd0 ? 0 : bytes[p++];
      if (kind === 0xc0 && program === undefined) program = a;
      if (kind === 0x90 && b > 0 && channel === undefined) channel = s & 15;
      const key = ((s & 15) << 8) | a;
      if (kind === 0x90 && b > 0) open.set(key, [...(open.get(key) ?? []), tick * 128 + b]);
      else if (kind === 0x80 || kind === 0x90) {
        const starts = open.get(key);
        const on = starts?.shift();
        if (on !== undefined) {
          const start = Math.floor(on / 128);
          notes.push({ beat: start / division, beats: (tick - start) / division, midi: a, vel: on % 128 });
        }
      } else if (kind === 0xe0) {
        bends.push({ beat: tick / division, value: Math.max(-1, Math.min(1, ((b << 7) + a - 8192) / 8192)) });
      } else if (kind === 0xd0) {
        pressures.push({ beat: tick / division, value: a / 127 });
      } else if (kind === 0xa0) {
        pressures.push({ beat: tick / division, note: a, value: b / 127 });
      } else if (kind === 0xb0 && a === 74) {
        slides.push({ beat: tick / division, value: b / 127 });
      }
    }
    for (const note of notes) {
      const lyric = lyrics.get(Math.round(note.beat * division));
      if (lyric) note.lyric = lyric;
    }
    notes.sort((x, y) => x.beat - y.beat || y.midi - x.midi);
    const expression: MidiExpression | undefined =
      bends.length || pressures.length || slides.length
        ? {
            ...(bends.length ? { bends } : {}),
            ...(pressures.length ? { pressures } : {}),
            ...(slides.length ? { slides } : {}),
          }
        : undefined;
    tracks.push({ name, channel, program, hasAddedMarker: addedLyrics || undefined, expression, notes });
    at = end;
  }
  return {
    bpm,
    tracks,
    meters: [...signatures].sort((a, b) => a[0] - b[0]).map(([beat, signature]) => ({ beat, signature })),
  };
}

/**
 * The piece, sung on a MIDI file's notes: each part takes the notes of the track named after it
 * (the names `midiBytes` writes), or, when no name matches, the tracks in order.
 * The words stay the piece's: a part's syllables go onto its new notes in time order, so a part
 * keeps its notes only when it has one per syllable. Moving, stretching and transposing notes all
 * keep the count; a part with notes added or deleted keeps its old notes and is reported.
 */
export function scoreFromMidi(
  piece: Piece,
  file: ReturnType<typeof parseMidi>,
): { piece: Piece; changed: string[]; kept: string[] } {
  const drums = file.tracks.filter((t) => t.name.trim().startsWith("beatbox "));
  const hits = drums
    .flatMap((t) => t.notes.map((n) => ({ ...n, id: t.name.trim().slice(8), vel: n.vel ?? 96 })))
    .sort((a, b) => a.beat - b.beat);
  const withNotes = file.tracks.filter((t) => t.notes.length && !BAND_TRACK_RE.test(t.name.trim()) && !drums.includes(t));
  // band parts come back by name; a file without them leaves the band as it was
  const band: BandPart[] = file.tracks.flatMap((t) => {
    const id = BAND_TRACK_RE.exec(t.name.trim())?.[1]?.toLowerCase() as BandId | undefined;
    return id && Object.hasOwn(BAND_SETUP, id)
      ? [
          {
            id,
            program: t.program ?? BAND_SETUP[id].program,
            channel: t.channel ?? BAND_SETUP[id].channel,
            notes: t.notes.map((n) => ({ ...n, vel: n.vel ?? 80 })),
          },
        ]
      : [];
  });
  const named = piece.tracks.some((t) => withNotes.some((m) => normTrackId(m.name) === t.id));
  const changed: string[] = [],
    kept: string[] = [];
  const tracks = piece.tracks.map((t, i) => {
    const m = named ? withNotes.find((x) => normTrackId(x.name) === t.id) : withNotes[i];
    if (!m) return t;
    const base = t.events.filter((e) => !e.added);
    const hasExtras =
      Boolean(m.hasAddedMarker) && m.notes.length > base.length && m.notes.filter((n) => !n.lyric).length === base.length;
    if (!hasExtras && m.notes.length !== base.length) {
      const mono = monophonizeMidiNotes(m.notes);
      const lyricSource =
        t.phrases?.join(" ") ||
        base.map((e) => e.text).filter(Boolean).join(" ");
      const syls = splitLyricsSafe(lyricSource.replace(/_/g, ""), piece.lang ?? "en");
      const fittedEvents = fitSyllablesToMidiNotes(syls, mono, "la");
      changed.push(t.id);
      const { phrases: _phrases, ...restTrack } = t;
      return {
        ...restTrack,
        channel: m.channel,
        program: m.program,
        ...(m.expression ? { midiExpression: m.expression } : {}),
        events: fittedEvents,
        phrases: fittedEvents.filter((e) => e.text !== "~" && e.text !== "-").map((e) => e.text),
      };
    }
    const same =
      m.notes.length === t.events.length &&
      m.notes.every((n, k) => {
        const e = t.events[k];
        return (
          (!e.added || n.lyric === e.text) &&
          Boolean(e.added) === Boolean(hasExtras && n.lyric) &&
          n.midi === e.midi &&
          Math.abs(n.beat - e.beat) < 1e-3 &&
          Math.abs(n.beats - e.beats) < 1e-3 &&
          (n.vel ?? 85) === (e.vel ?? 85)
        );
      });
    const routingChanged = (m.channel ?? i) !== (t.channel ?? i) || m.program !== t.program;
    const exprChanged = JSON.stringify(m.expression ?? null) !== JSON.stringify(t.midiExpression ?? null);
    if (same && !routingChanged && !exprChanged) return t;
    changed.push(t.id);
    let next = 0;
    const events = m.notes.map((n) => {
      const syllable = hasExtras && n.lyric ? { added: true, text: n.lyric } : base[next++];
      return { ...syllable, beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel };
    });
    const imported: Track = {
      ...t,
      channel: m.channel,
      program: m.program,
      ...(m.expression ? { midiExpression: m.expression } : {}),
      events,
    };
    return hasExtras ? withAddedLyrics(imported) : imported;
  });
  const end = Math.max(
    piece.beats,
    ...tracks.flatMap((t) => t.events.map((n) => n.beat + n.beats)),
    ...band.flatMap((t) => t.notes.map((n) => n.beat + n.beats)),
    ...hits.map((n) => n.beat + n.beats),
  );
  if (drums.length && JSON.stringify(piece.beat?.notes) !== JSON.stringify(hits)) changed.push("beatbox");
  const key = (parts: BandPart[]) =>
    JSON.stringify(
      parts
        .map((b) => [
          b.id,
          b.channel,
          b.program,
          b.notes
            .map((n) => [Math.round(n.beat * PPQ), Math.round((n.beat + n.beats) * PPQ), n.midi, n.vel])
            .sort((x, y) => x[0] - y[0] || x[2] - y[2]),
        ])
        .sort(),
    );
  if (band.length && key(band) !== key(authoredBandParts(piece))) changed.push("band");
  const bpm = file.bpm && Math.round(60000000 / file.bpm) !== Math.round(60000000 / piece.bpm) ? file.bpm : piece.bpm;
  if (bpm !== piece.bpm) changed.push("tempo");
  const meter = file.meters?.length ? file.meters.find((m) => m.beat === 0)?.signature ?? "4/4" : piece.meter;
  const meterChanges = file.meters?.length ? file.meters.filter((m) => m.beat > 0) : piece.meterChanges;
  if (
    (meter ?? "4/4") !== (piece.meter ?? "4/4") ||
    JSON.stringify(meterChanges ?? []) !== JSON.stringify(piece.meterChanges ?? [])
  )
    changed.push("meter");
  return {
    piece: {
      ...piece,
      ...(changed.includes("meter") ? { meter, meterChanges } : {}),
      tracks,
      ...(drums.length ? { beat: { text: piece.beat?.text ?? "", swing: piece.beat?.swing ?? 0, notes: hits } } : {}),
      beats: end,
      bpm,
      ...(band.length ? { band } : {}),
    },
    changed,
    kept,
  };
}

function monophonizeMidiNotes(notes: MidiTrackIn["notes"]) {
  const sorted = notes
    .filter((n) => n.beats > 0.02)
    .map((n) => ({ ...n, beats: Math.max(0.08, n.beats) }))
    .sort((a, b) => a.beat - b.beat || b.midi - a.midi);
  const out: typeof sorted = [];
  for (const n of sorted) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(n.beat - prev.beat) < 0.02) continue;
    if (prev && prev.beat + prev.beats > n.beat) prev.beats = Math.max(0.06, n.beat - prev.beat);
    out.push(n);
  }
  return out;
}

function splitLyricsSafe(text: string, lang: Lang = "en"): Syllable[] {
  if (chimeraReady()) return call<Syllable[]>("lyricsToSyllables", { text, lang });
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ({
      text: w,
      onset: [],
      nucleus: { ipa: "ɑ" },
      coda: [],
      wordEnd: true,
      phraseEnd: false,
    }));
}

/**
 * Fit `syls` onto `mono` MIDI notes using CHIMERA's official `fitLine` (`@chimera/song/fit.ts`),
 * preserving authored MIDI beat positions whenever note counts aren't split/merged and placing
 * split/merged notes cleanly on the beat timeline.
 */
function fitSyllablesToMidiNotes(
  syls: Syllable[],
  mono: readonly { beat: number; beats: number; midi: number; vel?: number }[],
  padWord: string,
): ScoreEvent[] {
  if (!mono.length) return [];
  if (!syls.length) {
    return mono.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85, text: padWord }));
  }
  const fitted = fitLine(
    syls,
    mono.map((n) => [n.midi, n.beats] as const),
  );
  // When fitLine kept a 1:1 note count (`mono.length >= syls.length && mono.length <= 2 * syls.length`),
  // preserve every MIDI note's exact start beat and velocity!
  if (fitted.notes.length === mono.length) {
    return fitted.notes.map((fn, i) => ({
      beat: mono[i]!.beat,
      beats: mono[i]!.beats,
      midi: fn.midi,
      vel: mono[i]!.vel ?? 85,
      text: fn.syl.melisma ? "~" : fn.syl.text || padWord,
    }));
  }
  // When fitLine split long notes (more syllables than notes) or merged tiny neighbours (> 2x notes),
  // advance beats proportionally from `mono[0].beat` while respecting rests between phrases.
  let cursor = mono[0]!.beat;
  const meanVel = Math.round(mono.reduce((s, n) => s + (n.vel ?? 85), 0) / mono.length);
  return fitted.notes.map((fn) => {
    const ev: ScoreEvent = {
      beat: cursor,
      beats: fn.beats,
      midi: fn.midi,
      vel: meanVel,
      text: fn.syl.melisma ? "~" : fn.syl.text || padWord,
    };
    cursor += fn.beats;
    return ev;
  });
}

/**
 * Open any Standard MIDI File (`Load .MID`) so every channel/track with notes loads into CHIMERA
 * stems — whether edited from the current song (including added/deleted notes fitted via `fitLine`)
 * or an external `.mid` with multilingual `FF 05` lyrics and MIDI expression.
 */
export function openMidiPiece(
  basePiece: Piece,
  file: ReturnType<typeof parseMidi>,
  castIds: readonly { id: string; register: [number, number]; pad?: string }[],
  fileName?: string,
): { piece: Piece; summary: string } {
  const norm = (raw: string) => normTrackId(raw, true);
  const knownCast = new Set(castIds.map((c) => c.id));
  const lang: Lang = basePiece.lang ?? "en";

  const beatTracks = file.tracks.filter((t) => t.name.trim().startsWith("beatbox "));
  const beatHits = beatTracks
    .flatMap((t) => t.notes.map((n) => ({ ...n, id: t.name.trim().slice(8), vel: n.vel ?? 96 })))
    .sort((a, b) => a.beat - b.beat);

  const band: BandPart[] = [];
  const vocalMidiTracks: MidiTrackIn[] = [];

  for (const t of file.tracks) {
    if (!t.notes.length || beatTracks.includes(t)) continue;
    const bm = BAND_TRACK_RE.exec(t.name.trim());
    if (bm) {
      const id = bm[1]!.toLowerCase() as BandId;
      band.push({
        id,
        program: t.program ?? BAND_SETUP[id].program,
        channel: t.channel ?? BAND_SETUP[id].channel,
        notes: t.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 80 })),
      });
      continue;
    }
    if (t.channel === 9) {
      band.push({
        id: "drums",
        program: 0,
        channel: 9,
        notes: t.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85 })),
      });
      continue;
    }
    // GM instrument program on channels 10..15 without a cast singer name -> route to matching BandId
    const idGuess = norm(t.name);
    if (!knownCast.has(idGuess) && !basePiece.tracks.some((bt) => bt.id === idGuess) && t.program !== undefined) {
      const pgm = t.program;
      const bandId: BandId | null =
        pgm >= 32 && pgm <= 39
          ? "bass"
          : pgm >= 24 && pgm <= 31
            ? "guitar"
            : pgm >= 8 && pgm <= 15
              ? "xylophone"
              : pgm >= 80 && pgm <= 95
                ? "arp"
                : t.channel !== undefined && t.channel >= 10
                  ? "keys"
                  : null;
      if (bandId) {
        band.push({
          id: bandId,
          program: pgm,
          channel: t.channel ?? BAND_SETUP[bandId].channel,
          notes: t.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 80 })),
        });
        continue;
      }
    }
    vocalMidiTracks.push(t);
  }

  const usedCast = new Set<string>();
  const pickVoiceForPitch = (notes: MidiTrackIn["notes"]) => {
    const mean = notes.reduce((s, n) => s + n.midi, 0) / Math.max(1, notes.length);
    const avail = castIds.filter((c) => !usedCast.has(c.id));
    const pool = avail.length ? avail : castIds;
    return (
      pool
        .slice()
        .sort(
          (a, b) =>
            Math.abs((a.register[0] + a.register[1]) / 2 - mean) -
            Math.abs((b.register[0] + b.register[1]) / 2 - mean),
        )[0]?.id ?? "tabby"
    );
  };

  const builtTracks: Track[] = [];
  const loadedLabels: string[] = [];

  for (const m of vocalMidiTracks) {
    const mono = monophonizeMidiNotes(m.notes);
    if (!mono.length) continue;
    const rawId = norm(m.name);
    const baseMatch = basePiece.tracks.find((bt) => bt.id === rawId && !usedCast.has(bt.id));
    const voiceId = baseMatch
      ? baseMatch.id
      : knownCast.has(rawId) && !usedCast.has(rawId)
        ? rawId
        : pickVoiceForPitch(mono);
    usedCast.add(voiceId);
    const padWord = castIds.find((c) => c.id === voiceId)?.pad ?? "la";

    const hasExternalLyrics =
      Boolean(baseMatch) &&
      !m.hasAddedMarker &&
      mono.some((n) => Boolean(n.lyric?.trim()) && !baseMatch!.events.some((be) => be.text === n.lyric));
    if (baseMatch && !hasExternalLyrics) {
      const fitted = scoreFromMidi({ ...basePiece, tracks: [baseMatch] }, { ...file, tracks: [m] });
      if (fitted.piece.tracks[0]) {
        builtTracks.push(fitted.piece.tracks[0]);
        loadedLabels.push(voiceId);
        continue;
      }
    }

    // Multilingual FF 05 lyric handling: preserve Unicode scripts, `-`/`~` melismas, and fit multi-syllable words!
    const hasAnyLyric = mono.some((n) => Boolean(n.lyric?.trim()));
    let events: ScoreEvent[];
    if (!hasAnyLyric) {
      events = mono.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85, text: padWord }));
    } else {
      const allTagged = mono.every((n) => Boolean(n.lyric?.trim()));
      if (allTagged) {
        events = mono.map((n, idx) => {
          const raw = n.lyric!.trim().replace(/^-+$|^~+$/, "~");
          if (raw === "~") {
            return { beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85, text: idx > 0 ? "~" : padWord };
          }
          const cleaned = raw.replace(/[-_]+$/g, "").trim();
          const syls = splitLyricsSafe(cleaned, lang);
          return {
            beat: n.beat,
            beats: n.beats,
            midi: n.midi,
            vel: n.vel ?? 85,
            text: syls.length === 1 ? syls[0]!.text || cleaned : syls[0]?.text || padWord,
          };
        });
      } else {
        // Phrase/word FF 05 lyrics placed on note runs: join in order and fit across `mono` via `fitLine`
        const joined = mono
          .map((n) => n.lyric?.trim() ?? "")
          .filter(Boolean)
          .join(" ");
        const syls = splitLyricsSafe(joined, lang);
        events = fitSyllablesToMidiNotes(syls, mono, padWord);
      }
    }

    builtTracks.push({
      id: voiceId,
      channel: m.channel,
      program: m.program,
      ...(m.expression ? { midiExpression: m.expression } : {}),
      events,
      phrases: events.filter((e) => e.text !== "~" && e.text !== "-").map((e) => e.text),
    });
    loadedLabels.push(voiceId);
  }

  const tracks = builtTracks.length ? builtTracks : basePiece.tracks;
  const end = Math.max(
    4,
    ...tracks.flatMap((t) => t.events.map((n) => n.beat + n.beats)),
    ...band.flatMap((b) => b.notes.map((n) => n.beat + n.beats)),
    ...beatHits.map((n) => n.beat + n.beats),
  );
  const bpm = file.bpm ? Math.max(30, Math.min(240, Math.round(file.bpm * 100) / 100)) : basePiece.bpm;
  const meter = file.meters?.length ? file.meters.find((m) => m.beat === 0)?.signature ?? "4/4" : basePiece.meter;
  const meterChanges = file.meters?.length ? file.meters.filter((m) => m.beat > 0) : basePiece.meterChanges;
  const cleanTitle = fileName ? fileName.replace(/\.(mid|midi)$/i, "") : undefined;
  const title =
    cleanTitle && !builtTracks.some((t) => basePiece.tracks.some((bt) => bt.id === t.id))
      ? cleanTitle.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
      : basePiece.title;

  const piece: Piece = {
    ...basePiece,
    title,
    midiFile: fileName ? `songs/${fileName.replace(/^songs\//, "")}` : basePiece.midiFile,
    midiNotice: undefined,
    bpm,
    beats: Math.ceil(end),
    meter,
    meterChanges,
    tracks,
    stage: builtTracks.length ? [...new Set(builtTracks.map((t) => t.id)), ...(band.length ? ["band"] : [])] : basePiece.stage,
    band: band.length ? band : basePiece.band,
    ...(beatHits.length ? { beat: { text: basePiece.beat?.text ?? "", swing: basePiece.beat?.swing ?? 0, notes: beatHits } } : {}),
  };

  const partsSummary = [
    ...(loadedLabels.length ? [`vocals: ${loadedLabels.join(", ")}`] : []),
    ...(band.length ? [`MIDI channels: ${band.map((b) => b.id).join(", ")}`] : []),
    ...(beatHits.length ? ["beatbox"] : []),
  ].join(" · ");

  return { piece, summary: `Loaded ${fileName ?? "MIDI"} (${partsSummary || "no notes"}).` };
}

// ------------------------------------------------------------------ bundled songs/*.mid loader

declare const require: {
  context(dir: string, recursive: boolean, match: RegExp): { keys(): string[]; (path: string): string };
};

function bundledScores(): Record<string, string> {
  if ((import.meta as ImportMeta & { webpack?: number }).webpack) {
    const files = require.context("../../songs", false, /\.mid$/);
    return Object.fromEntries(files.keys().map((key) => [key.slice(2, -4), files(key)]));
  }
  if (typeof Bun !== "undefined") return {};
  const files = import.meta.glob<string>("../../songs/*.mid", { eager: true, import: "default", query: "?url&inline" });
  return Object.fromEntries(Object.entries(files).map(([path, data]) => [path.split("/").pop()!.slice(0, -4), data]));
}

const bundledSongSources = bundledScores();
const parsedSongCache = new Map<string, ReturnType<typeof parseMidi>>();

/** The dev server saved this file. Use the same score when the song is reopened in this tab. */
export function rememberSavedMidi(id: string, bytes: Uint8Array): void {
  parsedSongCache.set(id, parseMidi(bytes));
}

function readSongScore(id: string) {
  let score = parsedSongCache.get(id);
  if (!score) {
    let bytes: Uint8Array;
    if (bundledSongSources[id]) {
      const uri = bundledSongSources[id];
      bytes = Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), (char) => char.charCodeAt(0));
    } else if (typeof Bun !== "undefined" && /^[a-z0-9-]+$/.test(id)) {
      const fs: typeof import("node:fs") = import.meta.require("node:fs");
      const file = import.meta.dir + "/../../songs/" + id + ".mid";
      if (!fs.existsSync(file)) return;
      bytes = fs.readFileSync(file);
    } else {
      return;
    }
    score = parseMidi(bytes);
    parsedSongCache.set(id, score);
  }
  return score;
}

export function withSongMidi(id: string, sheet: Piece, originalSheet?: Piece): Piece {
  const midiFile = `songs/${id}.mid`;
  try {
    const score = readSongScore(id);
    if (!score) return sheet;
    const { piece, kept } = scoreFromMidi(sheet, score);
    if (originalSheet) {
      if (sheet.bpm !== originalSheet.bpm) piece.bpm = sheet.bpm;
      piece.tracks = piece.tracks.map((track, i) => {
        const draft = sheet.tracks[i],
          original = originalSheet.tracks.find((t) => t.id === track.id);
        if (!original || original.events.length !== draft.events.length) return draft;
        if (track.events.filter((n) => !n.added).length !== original.events.length) return track;
        let sheetIndex = 0;
        return {
          ...track,
          events: track.events.map((n) => {
            if (n.added) return n;
            const j = sheetIndex++;
            const a = original.events[j],
              b = draft.events[j];
            return {
              ...n,
              midi: a.midi === b.midi ? n.midi : b.midi,
              beat: a.beat === b.beat ? n.beat : b.beat,
              beats: a.beats === b.beats ? n.beats : b.beats,
            };
          }),
        };
      });
    }
    const midiNotice = kept.length
      ? `Using lyric-sheet notes for ${kept.join(", ")}. Match the MIDI note count to the words.`
      : undefined;
    return { ...piece, midiFile, midiNotice };
  } catch (error) {
    return {
      ...sheet,
      midiFile,
      midiNotice: `Using the lyric sheet. ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
