import type { Piece, Track } from "../musicTypes.ts";
import { authoredBandParts, BAND_SETUP, type BandId, type BandPart } from "../band.ts";
import { fitSyllablesToMidiNotes, monophonizeMidiNotes, splitLyricsSafe } from "./fitLyrics.ts";
import { BAND_TRACK_RE, normTrackId, PPQ, withAddedLyrics, type MidiFileData, type MidiTrackIn } from "./types.ts";

function bandSignature(parts: BandPart[]): string {
  return JSON.stringify(
    parts
      .map((b) => [
        b.id,
        b.channel,
        b.program,
        b.notes
          .map((n) => [Math.round(n.beat * PPQ), Math.round((n.beat + n.beats) * PPQ), n.midi, n.vel])
          .sort((x, y) => x[0]! - y[0]! || x[2]! - y[2]!),
      ])
      .sort(),
  );
}

function applyMidiToTrack(t: Track, m: MidiTrackIn, i: number, piece: Piece, changed: string[]): Track {
  const base = t.events.filter((e) => !e.added);
  const hasExtras =
    Boolean(m.hasAddedMarker) && m.notes.length > base.length && m.notes.filter((n) => !n.lyric).length === base.length;
  if (!hasExtras && m.notes.length !== base.length) {
    const mono = monophonizeMidiNotes(m.notes);
    const lyricSource = t.phrases?.join(" ") || base.map((e) => e.text).filter(Boolean).join(" ");
    const fittedEvents = fitSyllablesToMidiNotes(splitLyricsSafe(lyricSource.replace(/_/g, ""), piece.lang ?? "en"), mono, "la");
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
      const e = t.events[k]!;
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
    const syllable = hasExtras && n.lyric ? { added: true, text: n.lyric } : base[next++]!;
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
}

/**
 * The piece, sung on a MIDI file's notes: each part takes the track named after it
 * (`midiBytes` track names), or tracks in order when no name matches.
 */
export function scoreFromMidi(piece: Piece, file: MidiFileData): { piece: Piece; changed: string[]; kept: string[] } {
  const drums = file.tracks.filter((t) => t.name.trim().startsWith("beatbox "));
  const hits = drums
    .flatMap((t) => t.notes.map((n) => ({ ...n, id: t.name.trim().slice(8), vel: n.vel ?? 96 })))
    .sort((a, b) => a.beat - b.beat);
  const withNotes = file.tracks.filter((t) => t.notes.length && !BAND_TRACK_RE.test(t.name.trim()) && !drums.includes(t));
  const band: BandPart[] = file.tracks.flatMap((t) => {
    const id = BAND_TRACK_RE.exec(t.name.trim())?.[1]?.toLowerCase() as BandId | undefined;
    return id && Object.hasOwn(BAND_SETUP, id)
      ? [{ id, program: t.program ?? BAND_SETUP[id].program, channel: t.channel ?? BAND_SETUP[id].channel, notes: t.notes.map((n) => ({ ...n, vel: n.vel ?? 80 })) }]
      : [];
  });
  const named = piece.tracks.some((t) => withNotes.some((m) => normTrackId(m.name) === t.id));
  const changed: string[] = [];
  const kept: string[] = [];
  const tracks = piece.tracks.map((t, i) => {
    const m = named ? withNotes.find((x) => normTrackId(x.name) === t.id) : withNotes[i];
    return m ? applyMidiToTrack(t, m, i, piece, changed) : t;
  });
  const end = Math.max(
    piece.beats,
    ...tracks.flatMap((t) => t.events.map((n) => n.beat + n.beats)),
    ...band.flatMap((t) => t.notes.map((n) => n.beat + n.beats)),
    ...hits.map((n) => n.beat + n.beats),
  );
  if (drums.length && JSON.stringify(piece.beat?.notes) !== JSON.stringify(hits)) changed.push("beatbox");
  if (band.length && bandSignature(band) !== bandSignature(authoredBandParts(piece))) changed.push("band");
  const bpm = file.bpm && Math.round(60000000 / file.bpm) !== Math.round(60000000 / piece.bpm) ? file.bpm : piece.bpm;
  if (bpm !== piece.bpm) changed.push("tempo");
  const meter = file.meters?.length ? (file.meters.find((m) => m.beat === 0)?.signature ?? "4/4") : piece.meter;
  const meterChanges = file.meters?.length ? file.meters.filter((m) => m.beat > 0) : piece.meterChanges;
  if ((meter ?? "4/4") !== (piece.meter ?? "4/4") || JSON.stringify(meterChanges ?? []) !== JSON.stringify(piece.meterChanges ?? [])) {
    changed.push("meter");
  }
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
