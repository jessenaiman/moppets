import type { Gesture, Lang } from "@chimera/wasm/types.ts";
import { planPhrases, planSong, speechToPhrases } from "./chimera.ts";
import type { Piece, ScoreEvent, Track } from "./music.ts";
import { applyVelocityAndPressure, buildBrightnessEvents, buildMidiBendGestures, type BrightnessEvent } from "./plan/expression.ts";
import { sungSyllables, trackArticulation } from "./plan/lyrics.ts";
import { midiToHz } from "./singerCore.ts";
import { beatSeconds, LEAD_IN } from "./timeline.ts";
import { buildSectionPostureGestures, buildVocalActingEvents, type VocalActingEvent } from "./vocalActing.ts";
import type { MoppetVoice } from "./voices.ts";

export { beatSeconds, LEAD_IN, pieceSeconds } from "./timeline.ts";
export { sungSyllables };

export interface TrackPlan {
  id: string;
  gestures: Gesture[];
  firstMidi: number;
  end: number;
  nasal: boolean;
  brightnessEvents?: BrightnessEvent[];
  actingEvents?: VocalActingEvent[];
}

function planSpeech(track: Track, piece: Piece, v: MoppetVoice): TrackPlan {
  const gestures: Gesture[] = [];
  const beat = beatSeconds(piece);
  const speechLang = piece.speechLang ?? piece.lang ?? "en";
  let end = LEAD_IN;
  for (const e of track.events) {
    const phrases = speechToPhrases(e.text, speechLang);
    if (!phrases.length) continue;
    const t0 = LEAD_IN + e.beat * beat, slot = e.beats * beat;
    const opts = { body: v.body, t0, f0: midiToHz(e.midi), englishSpeech: speechLang === "en" || speechLang === "ipa" };
    let plan = planPhrases(phrases, opts);
    if (plan.end - t0 > slot + 0.02) plan = planPhrases(phrases, { ...opts, rate: Math.min(1.6, (plan.end - t0) / slot) });
    gestures.push(...plan.gestures);
    end = Math.max(end, plan.end + 0.3);
  }
  return { id: track.id, gestures, firstMidi: track.events[0].midi, end, nasal: true };
}

export function planTrack(track: Track, piece: Piece, v: MoppetVoice): TrackPlan {
  if (piece.kind === "skit") return planSpeech(track, piece, v);
  const gestures: Gesture[] = [];
  const beat = beatSeconds(piece);
  const lang: Lang = piece.lang ?? "en";
  const syllables = trackArticulation(track, lang);
  let group: ScoreEvent[] = [];
  let end = LEAD_IN;
  const flush = () => {
    if (!group.length) return;
    const notes = group.map((e) => ({ midi: e.midi, beats: e.beats, syl: syllables.get(e)! }));
    const plan = planSong(notes, { body: v.body, bpm: piece.bpm, t0: LEAD_IN + group[0].beat * beat, vibrato: v.vibrato });
    gestures.push(...applyVelocityAndPressure(plan.gestures, group, track.midiExpression?.pressures, beat, v.source.pressure ?? 9));
    end = Math.max(end, plan.end + 0.3);
    group = [];
  };
  for (const e of track.events) {
    const last = group[group.length - 1];
    if (last && (Math.abs(last.beat + last.beats - e.beat) > 1e-6 || (track.phrases && last.line !== e.line))) flush();
    group.push(e);
  }
  flush();
  const bendGestures = buildMidiBendGestures(track, beat);
  if (bendGestures.length) gestures.push(...bendGestures);
  const postureGestures = buildSectionPostureGestures(piece, v);
  if (postureGestures.length) gestures.push(...postureGestures);
  const brightnessEvents = buildBrightnessEvents(track, beat, v);
  const actingEvents = buildVocalActingEvents(piece, v, Boolean(brightnessEvents?.length));
  return {
    id: track.id,
    gestures,
    firstMidi: track.events[0].midi,
    end,
    nasal: false,
    ...(brightnessEvents ? { brightnessEvents } : {}),
    ...(actingEvents.length ? { actingEvents } : {}),
  };
}
