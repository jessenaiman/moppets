import type { Gesture } from "@chimera/wasm/types.ts";
import type { Piece } from "./music.ts";
import { beatSeconds, LEAD_IN } from "./timeline.ts";
import type { MoppetSource, MoppetVoice } from "./voices.ts";

type VocalMood = "intimate" | "story" | "bright" | "drive" | "finale";

interface MoodProfile {
  readonly pressureMul: number;
  readonly breathiness: number;
  readonly tension: number;
  readonly brightness: number;
  readonly roughness: number;
  readonly epilarynx: number;
  readonly larynx: number;
  readonly ventricular: number;
}

const MOOD_PROFILES: Readonly<Record<VocalMood, MoodProfile>> = {
  intimate: { pressureMul: 0.96, breathiness: 0.06, tension: -0.05, brightness: -0.08, roughness: 0, epilarynx: -0.06, larynx: -0.04, ventricular: 0 },
  story: { pressureMul: 1, breathiness: 0, tension: 0, brightness: 0, roughness: 0, epilarynx: 0, larynx: 0, ventricular: 0 },
  bright: { pressureMul: 1.07, breathiness: -0.02, tension: 0.05, brightness: 0.12, roughness: 0, epilarynx: 0.08, larynx: 0.03, ventricular: 0 },
  drive: { pressureMul: 1.12, breathiness: -0.04, tension: 0.08, brightness: 0.16, roughness: 0.05, epilarynx: 0.12, larynx: 0.05, ventricular: 0.04 },
  finale: { pressureMul: 1.1, breathiness: -0.03, tension: 0.06, brightness: 0.14, roughness: 0.03, epilarynx: 0.1, larynx: 0.04, ventricular: 0.02 },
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

function gruffAccent(voiceId: string, mood: VocalMood): { roughness: number; ventricular: number } {
  if (voiceId !== "gruff") return { roughness: 0, ventricular: 0 };
  if (mood === "drive") return { roughness: 0.09, ventricular: 0.1 };
  if (mood === "bright" || mood === "finale") return { roughness: 0.06, ventricular: 0.08 };
  return { roughness: 0, ventricular: 0 };
}

function resolveSectionSource(voice: MoppetVoice, mood: VocalMood, includeBrightness: boolean): Partial<MoppetSource> {
  const p = MOOD_PROFILES[mood];
  const growl = gruffAccent(voice.id, mood);
  const src: Partial<MoppetSource> = {
    pressure: round3(clamp((voice.source.pressure ?? 9) * p.pressureMul, 7.0, 13.5)),
    breathiness: round3(clamp((voice.source.breathiness ?? 0.15) + p.breathiness, 0.02, 0.45)),
    tension: round3(clamp((voice.source.tension ?? 0.5) + p.tension, 0.25, 0.85)),
    roughness: round3(clamp((voice.source.roughness ?? 0.08) + p.roughness + growl.roughness, 0, 0.55)),
  };
  if (includeBrightness) {
    src.brightness = round3(clamp((voice.source.brightness ?? 0.28) + p.brightness, 0.08, 0.88));
  }
  return src;
}

export function buildVocalActingEvents(
  piece: Piece,
  voice: MoppetVoice,
  hasBrightnessSlides: boolean,
): VocalActingEvent[] {
  if (piece.kind === "skit" || !piece.sections?.length) return [];
  const bs = beatSeconds(piece);
  const out: VocalActingEvent[] = [];
  for (const sec of piece.sections) {
    const mood = classifySectionMood(sec.name, piece.title);
    const time = round3(LEAD_IN + sec.beat * bs);
    const source = resolveSectionSource(voice, mood, !hasBrightnessSlides);
    out.push({ section: sec.name, mood, time, source });
  }
  return out;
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
  return out;
}
