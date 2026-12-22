/**
 * Talking skits: the Moppets speak instead of sing. A skit is scenes of lines; each line is said by
 * one Moppet in its own voice (body, size, posture and folds from the cast recipe), through
 * CHIMERA's speech planner (`planPhrases` + `wordSpans`). The skit becomes a Piece on a seconds
 * grid (60 bpm: a beat is a second), with exact `plan.end` line durations and segment-timed word
 * spans for captions and stage blocking.
 */
import { chimeraReady, planPhrases, speechToPhrases, wordSpans } from "./chimera.ts";
import { GESTURES, type GestureName } from "./gestures.ts";
import type {
  CinemaCameraCue,
  Piece,
  ScoreEvent,
  SpeechLang,
  StageBlockingCue,
  Track,
} from "./musicTypes.ts";
import { SONG_FILES } from "./songs.ts";
import type { Skit, SkitLine } from "./songTypes.ts";
import { CAST, type MoppetVoice } from "./voices.ts";
import skitAudioManifest from "./skitAudioManifest.json";

interface RecordedSkitLine {
  readonly who: string;
  readonly say: string;
  readonly url: string;
  readonly durationSec: number;
  readonly words?: readonly { readonly text: string; readonly start: number; readonly end: number }[];
}

interface RecordedSkitEntry {
  readonly id: string;
  readonly scenes: readonly (readonly RecordedSkitLine[])[];
}

const RECORDED_SKITS: Readonly<Record<string, RecordedSkitEntry>> =
  (skitAudioManifest as { skits?: Record<string, RecordedSkitEntry> }).skits ?? {};

function findRecordedLine(skitId: string, sceneIdx: number, lineIdx: number, line: SkitLine): RecordedSkitLine | null {
  const rec = RECORDED_SKITS[skitId]?.scenes?.[sceneIdx]?.[lineIdx];
  if (!rec) return null;
  if (rec.who !== line.who || rec.say.trim() !== line.say.trim()) return null;
  return rec;
}

export type { Skit, SkitLine };

/** Silence between two lines, and between two scenes (the cast changes places). */
const TURN = 0.45, SCENE = 2;

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Speaking pitch: a semitone above the bottom of the Moppet's singing register, as a speaking voice sits. */
export const speakingMidi = (v: Pick<MoppetVoice, "register">) => v.register[0] + 1;

function planSkitLine(
  say: string,
  v: MoppetVoice,
  t0: number,
  lang: SpeechLang = "en",
): { beats: number; words: { text: string; startBeat: number; endBeat: number }[] } {
  const clean = say.trim();
  if (!clean) return { beats: 0.4, words: [] };
  if (!chimeraReady()) {
    const tokens = clean.split(/\s+/).filter(Boolean);
    const beats = Math.max(0.55, +(0.45 + tokens.length * 0.34).toFixed(3));
    return { beats, words: [] };
  }
  const phrases = speechToPhrases(clean, lang);
  if (!phrases.length) return { beats: 0.55, words: [] };
  const plan = planPhrases(phrases, {
    body: v.body,
    t0,
    f0: midiHz(speakingMidi(v)),
    englishSpeech: lang === "en" || lang === "ipa",
  });
  const beats = Math.max(0.35, +(plan.end - t0).toFixed(3));
  const rawSpans = wordSpans(phrases, plan);
  const displayTokens = lang === "ipa" ? [] : clean.split(/\s+/).filter(Boolean);
  const words = rawSpans.map((w, idx) => ({
    text: displayTokens.length === rawSpans.length ? displayTokens[idx]! : w.text,
    startBeat: +w.t0.toFixed(3),
    endBeat: +Math.max(w.t0 + 0.04, w.t1).toFixed(3),
  }));
  return { beats, words };
}

/** Exact spoken duration of `say` in seconds from CHIMERA's `planPhrases`. */
export function lineSeconds(say: string, voice: MoppetVoice = CAST[0]!, lang: SpeechLang = "en"): number {
  return planSkitLine(say, voice, 0, lang).beats;
}

export function makeSkit(skit: Skit, voices: readonly MoppetVoice[] = CAST): Piece {
  const events = new Map<string, ScoreEvent[]>();
  const scenes: NonNullable<Piece["scenes"]> = [];
  const cues: NonNullable<Piece["cues"]> = [];
  const takes: NonNullable<Piece["takes"]> = [];
  const blocking: StageBlockingCue[] = [];
  const cameraCues: CinemaCameraCue[] = [];
  const lang: SpeechLang = skit.lang ?? "en";
  let t = 1;
  skit.scenes.forEach((scene, s) => {
    if (s) t += SCENE - TURN;
    const start = t;
    for (const [i, line] of scene.entries()) {
      const v = voices.find((x) => x.id === line.who);
      if (!v) throw new Error(`${skit.title}: no Moppet called ${line.who}`);
      const lineStart = +t.toFixed(3);
      const recorded = findRecordedLine(skit.id, s, i, line);
      const planned = recorded
        ? {
            beats: Math.max(0.35, +recorded.durationSec.toFixed(3)),
            words: (recorded.words ?? []).map((w) => ({
              text: w.text,
              startBeat: +(lineStart + w.start).toFixed(3),
              endBeat: +(lineStart + Math.max(w.start + 0.04, w.end)).toFixed(3),
            })),
          }
        : planSkitLine(line.say, v, lineStart, lang);
      const beats = planned.beats;
      const last = s === skit.scenes.length - 1 && i === scene.length - 1;
      const act = line.do ?? (/\?\s*$/.test(line.say) ? "tilt" : undefined);
      if (act) cues.push({ beat: lineStart, who: v.id, gesture: act });
      if (line.take) takes.push({ beat: lineStart, who: v.id, take: line.take, beats });
      for (const mv of line.moves ?? []) {
        blocking.push({
          beat: lineStart,
          beats: mv.beats ?? beats,
          who: v.id,
          action: mv.action,
          ...(mv.target ? { target: mv.target } : {}),
        });
      }
      if (line.cam) cameraCues.push({ beat: lineStart, beats, who: v.id, preset: line.cam });
      const react = line.react ?? (last ? "laugh" : undefined);
      if (react) {
        for (const who of new Set(scene.map((l) => l.who))) {
          if (who !== v.id) cues.push({ beat: +(lineStart + beats - 0.2).toFixed(3), who, gesture: react });
        }
      }
      if (last) cues.push({ beat: +(lineStart + beats + 1.4).toFixed(3), who: v.id, gesture: "bow" });
      const list = events.get(v.id) ?? [];
      list.push({
        beat: lineStart,
        beats,
        midi: speakingMidi(v),
        text: line.say,
        line: i,
        ...(planned.words.length ? { words: planned.words } : {}),
        ...(recorded ? { audioUrl: recorded.url } : {}),
      });
      events.set(v.id, list);
      t = lineStart + beats + TURN;
    }
    scenes.push({ beat: start, beats: t - start, cast: [...new Set(scene.map((l) => l.who))] });
  });
  // tracks in cast order, so each Moppet keeps its place on the stage and in the mix
  const tracks: Track[] = voices.filter((v) => events.has(v.id)).map((v) => ({ id: v.id, events: events.get(v.id)! }));
  // the final bow happens on stage, so the skit runs until it is done
  const end = Math.max(t, ...cues.map((c) => c.beat + 1.4));
  scenes[scenes.length - 1].beats = end - scenes[scenes.length - 1].beat;
  return {
    kind: "skit",
    title: skit.title,
    ...(skit.lang ? { speechLang: skit.lang } : {}),
    key: "D",
    mode: "major",
    bpm: 60,
    beats: Math.ceil(end),
    chords: [],
    tracks,
    stage: tracks.map((tr) => tr.id),
    scenes,
    cues,
    ...(takes.length ? { takes } : {}),
    ...(blocking.length ? { blocking } : {}),
    ...(cameraCues.length ? { cameraCues } : {}),
    description: skit.description,
  };
}

/** The written skits, from their lead sheets in songs/ (`kind: skit`). */
export const SKITS: Skit[] = SONG_FILES.flatMap((f) => (f.kind === "skit" ? [f.skit] : []));
export type SkitId = string;

/** What stops a script being performed: a speaker not in the cast, or too much to say. */
export function skitProblems(s: Partial<Skit>, voices: readonly MoppetVoice[] = CAST): string[] {
  if (!s.title || !Array.isArray(s.scenes) || !s.scenes.length) return ["it needs a title and at least one scene"];
  const out: string[] = [];
  const ids = new Set(voices.map((v) => v.id));
  const lines = s.scenes.flat();
  const strangers = [...new Set(lines.filter((l) => !ids.has(l?.who)).map((l) => String(l?.who)))];
  if (strangers.length) out.push(`these are not Moppets: ${strangers.join(", ")} (use ${[...ids].join(", ")})`);
  if (lines.length < 4 || lines.length > 14) out.push(`it has ${lines.length} lines; write 4 to 14`);
  const odd = lines.flatMap((l) => [l?.do, l?.react]).filter((g) => g !== undefined && !GESTURES.includes(g as GestureName));
  if (odd.length) out.push(`unknown gestures: ${[...new Set(odd)].join(", ")} (use ${GESTURES.join(", ")})`);
  const long = lines.filter((l) => typeof l?.say !== "string" || !l.say.trim() || l.say.length > 140);
  if (long.length) out.push(`${long.length} lines are empty or longer than 140 characters`);
  return out;
}
