import type { Gesture } from "@chimera/wasm/types.ts";
import type { Piece } from "./music.ts";
import { beatSeconds, LEAD_IN } from "./timeline.ts";
import type { MoppetSource, MoppetVoice } from "./voices.ts";

type VocalMood = "intimate" | "story" | "bright" | "drive" | "finale";
type PhraseAccent = "crisp" | "callout" | "horn" | "bloom";

interface ActingProfile {
  readonly pressureMul: number;
  readonly breathiness: number;
  readonly tension: number;
  readonly brightness: number;
  readonly roughness: number;
  readonly epilarynx: number;
  readonly larynx: number;
  readonly ventricular: number;
}

interface PhraseSpan {
  readonly text: string;
  readonly startBeat: number;
  readonly endBeat: number;
  readonly mood: VocalMood;
  readonly accent: PhraseAccent | null;
}

const ZERO_PROFILE: ActingProfile = {
  pressureMul: 1,
  breathiness: 0,
  tension: 0,
  brightness: 0,
  roughness: 0,
  epilarynx: 0,
  larynx: 0,
  ventricular: 0,
};

const MOOD_PROFILES: Readonly<Record<VocalMood, ActingProfile>> = {
  intimate: { pressureMul: 0.96, breathiness: 0.05, tension: -0.02, brightness: -0.04, roughness: 0, epilarynx: -0.03, larynx: -0.03, ventricular: 0 },
  story: ZERO_PROFILE,
  bright: { pressureMul: 1.09, breathiness: -0.02, tension: 0.06, brightness: 0.14, roughness: 0, epilarynx: 0.11, larynx: 0.04, ventricular: 0 },
  drive: { pressureMul: 1.14, breathiness: -0.04, tension: 0.09, brightness: 0.18, roughness: 0.05, epilarynx: 0.15, larynx: 0.06, ventricular: 0.04 },
  finale: { pressureMul: 1.11, breathiness: -0.02, tension: 0.05, brightness: 0.13, roughness: 0.02, epilarynx: 0.13, larynx: 0.01, ventricular: 0.02 },
};

const ACCENT_DELTAS: Readonly<Record<PhraseAccent, ActingProfile>> = {
  crisp: { pressureMul: 1.01, breathiness: -0.03, tension: 0.03, brightness: 0.05, roughness: 0, epilarynx: 0.04, larynx: 0.01, ventricular: 0 },
  callout: { pressureMul: 1.06, breathiness: -0.02, tension: 0.05, brightness: 0.08, roughness: 0.01, epilarynx: 0.09, larynx: 0.04, ventricular: 0.01 },
  horn: { pressureMul: 1.05, breathiness: -0.02, tension: 0.06, brightness: 0.1, roughness: 0.04, epilarynx: 0.11, larynx: 0.05, ventricular: 0.03 },
  bloom: { pressureMul: 1.04, breathiness: 0.01, tension: -0.01, brightness: 0.04, roughness: -0.01, epilarynx: 0.07, larynx: -0.04, ventricular: 0 },
};

export interface VocalActingEvent {
  readonly section: string;
  readonly mood: VocalMood;
  readonly time: number;
  readonly source: Partial<MoppetSource>;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

function classifySectionMood(name: string, pieceTitle: string): VocalMood {
  const n = name.toLowerCase();
  if (/(quiet|lullaby|whisper|hush|bridge|soft|dream|rest|saddle)/.test(n)) return "intimate";
  if (/(finale|curtain|outro|payoff|ending|\bbig\b)/.test(n)) return "finale";
  if (/(rock|overdrive|shred|power|horn|break|stamp)/.test(n)) return "drive";
  if (/(chorus|trot|hook|refrain|clap|dance|shout|gallop)/.test(n)) {
    return /(overdrive|rock)/i.test(pieceTitle) ? "drive" : "bright";
  }
  return "story";
}

function classifyPhraseAccent(text: string, mood: VocalMood): PhraseAccent | null {
  const t = text.trim();
  if (!t) return null;
  if (mood === "finale" && /\b(whoa|bow)\b/i.test(t)) return "bloom";
  if (/\b(honk|horn|beep|no\s+hands|bounce|spin\s+those)\b/i.test(t)) return "horn";
  if (/\b(clip\s+clop|whoa\s+there|hang\s+on|ride\s+on|hey|woo|yeah)\b/i.test(t)) return "callout";
  if (mood === "intimate") return "crisp";
  const words = t.split(/\s+/).filter(Boolean).length;
  if (t.endsWith("!") && words <= 3 && mood !== "finale") return "callout";
  return null;
}

function gruffAccent(voiceId: string, mood: VocalMood): { roughness: number; ventricular: number } {
  if (voiceId !== "gruff") return { roughness: 0, ventricular: 0 };
  if (mood === "drive") return { roughness: 0.09, ventricular: 0.1 };
  if (mood === "bright" || mood === "finale") return { roughness: 0.06, ventricular: 0.08 };
  return { roughness: 0, ventricular: 0 };
}

function sectionAt(piece: Piece, beat: number): { name: string; beat: number; nextBeat: number } | undefined {
  const secs = piece.sections;
  if (!secs?.length) return undefined;
  let idx = 0;
  for (let i = 0; i < secs.length; i++) {
    if (secs[i]!.beat <= beat + 1e-6) idx = i;
    else break;
  }
  return { ...secs[idx]!, nextBeat: secs[idx + 1]?.beat ?? piece.beats };
}

function combineProfile(mood: VocalMood, accent: PhraseAccent | null): ActingProfile {
  const m = MOOD_PROFILES[mood];
  if (!accent) return m;
  const d = ACCENT_DELTAS[accent];
  return {
    pressureMul: m.pressureMul * d.pressureMul,
    breathiness: m.breathiness + d.breathiness,
    tension: m.tension + d.tension,
    brightness: m.brightness + d.brightness,
    roughness: m.roughness + d.roughness,
    epilarynx: m.epilarynx + d.epilarynx,
    larynx: m.larynx + d.larynx,
    ventricular: m.ventricular + d.ventricular,
  };
}

function resolveActingSource(
  voice: MoppetVoice,
  mood: VocalMood,
  accent: PhraseAccent | null,
  includeBrightness: boolean,
): Partial<MoppetSource> {
  const p = combineProfile(mood, accent);
  const growl = gruffAccent(voice.id, mood);
  const src: Partial<MoppetSource> = {
    pressure: round3(clamp((voice.source.pressure ?? 9) * p.pressureMul, 6.8, 13.5)),
    breathiness: round3(clamp((voice.source.breathiness ?? 0.15) + p.breathiness, 0.02, 0.45)),
    tension: round3(clamp((voice.source.tension ?? 0.5) + p.tension, 0.25, 0.88)),
    roughness: round3(clamp((voice.source.roughness ?? 0.08) + p.roughness + growl.roughness, 0, 0.55)),
  };
  if (includeBrightness) {
    src.brightness = round3(clamp((voice.source.brightness ?? 0.28) + p.brightness, 0.08, 0.9));
  }
  return src;
}

function collectTrackPhrases(piece: Piece, voiceId: string): PhraseSpan[] {
  const track = piece.tracks.find((t) => t.id === voiceId);
  if (!track?.phrases?.length) return [];
  const spans: PhraseSpan[] = [];
  let lineIdx = -1;
  let startBeat = 0;
  let endBeat = 0;
  const flush = () => {
    if (lineIdx < 0) return;
    const text = track.phrases![lineIdx] ?? "";
    const sec = sectionAt(piece, startBeat);
    const mood = classifySectionMood(sec?.name ?? "", piece.title);
    spans.push({ text, startBeat, endBeat, mood, accent: classifyPhraseAccent(text, mood) });
    lineIdx = -1;
  };
  for (const ev of track.events) {
    if (ev.line === undefined) continue;
    const evEnd = ev.beat + ev.beats;
    if (ev.line !== lineIdx || ev.beat > endBeat + 0.05) {
      flush();
      lineIdx = ev.line;
      startBeat = ev.beat;
    }
    endBeat = evEnd;
  }
  flush();
  return spans;
}

export function buildVocalActingEvents(
  piece: Piece,
  voice: MoppetVoice,
  hasBrightnessSlides: boolean,
): VocalActingEvent[] {
  if (piece.kind === "skit" || !piece.sections?.length) return [];
  const bs = beatSeconds(piece);
  const byTime = new Map<number, VocalActingEvent>();
  for (const sec of piece.sections) {
    const mood = classifySectionMood(sec.name, piece.title);
    const time = round3(LEAD_IN + sec.beat * bs);
    byTime.set(time, { section: sec.name, mood, time, source: resolveActingSource(voice, mood, null, !hasBrightnessSlides) });
  }
  for (const p of collectTrackPhrases(piece, voice.id)) {
    if (!p.accent) continue;
    const sec = sectionAt(piece, p.startBeat);
    const tStart = round3(LEAD_IN + p.startBeat * bs);
    byTime.set(tStart, { section: sec?.name ?? "", mood: p.mood, time: tStart, source: resolveActingSource(voice, p.mood, p.accent, !hasBrightnessSlides) });
    if (sec && p.endBeat < sec.nextBeat - 0.05) {
      const tEnd = round3(LEAD_IN + p.endBeat * bs);
      if (!byTime.has(tEnd)) {
        byTime.set(tEnd, { section: sec.name, mood: p.mood, time: tEnd, source: resolveActingSource(voice, p.mood, null, !hasBrightnessSlides) });
      }
    }
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function buildSectionPostureGestures(piece: Piece, voice: MoppetVoice): Gesture[] {
  if (piece.kind === "skit" || !piece.sections?.length) return [];
  const bs = beatSeconds(piece);
  const out: Gesture[] = [];
  piece.sections.forEach((sec, idx) => {
    const mood = classifySectionMood(sec.name, piece.title);
    const p = MOOD_PROFILES[mood];
    const growl = gruffAccent(voice.id, mood);
    if (p.epilarynx === 0 && p.larynx === 0 && p.ventricular === 0 && growl.ventricular === 0) return;
    const nextBeat = piece.sections![idx + 1]?.beat ?? piece.beats;
    const t0 = LEAD_IN + sec.beat * bs;
    const t1 = Math.max(t0 + 0.25, LEAD_IN + nextBeat * bs);
    out.push({
      t0,
      t1,
      rampIn: 0.18,
      rampOut: 0.25,
      strength: 1.0,
      targets: {
        larynx: round3(clamp((voice.artic.larynx ?? 0) + p.larynx, -1.2, 1.2)),
        epilarynx: round3(clamp((voice.artic.epilarynx ?? 0.12) + p.epilarynx, 0, 0.9)),
        ventricular: round3(clamp((voice.artic.ventricular ?? 0) + p.ventricular + growl.ventricular, 0, 0.7)),
      },
      label: "character",
    });
  });
  for (const ph of collectTrackPhrases(piece, voice.id)) {
    if (!ph.accent || ph.accent === "crisp") continue;
    const p = combineProfile(ph.mood, ph.accent);
    const growl = gruffAccent(voice.id, ph.mood);
    const t0 = LEAD_IN + ph.startBeat * bs;
    const t1 = Math.max(t0 + 0.18, LEAD_IN + ph.endBeat * bs);
    out.push({
      t0,
      t1,
      rampIn: 0.06,
      rampOut: 0.12,
      strength: 1.0,
      targets: {
        larynx: round3(clamp((voice.artic.larynx ?? 0) + p.larynx, -1.2, 1.2)),
        epilarynx: round3(clamp((voice.artic.epilarynx ?? 0.12) + p.epilarynx, 0, 0.9)),
        ventricular: round3(clamp((voice.artic.ventricular ?? 0) + p.ventricular + growl.ventricular, 0, 0.7)),
      },
      label: "character",
    });
  }
  return out;
}
