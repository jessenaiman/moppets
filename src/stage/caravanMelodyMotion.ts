import { KEYS, SCALES, type Piece } from "../choir/musicTypes.ts";

export type BeatAccent = "kick" | "snare" | "hat" | null;

export interface MelodySignal {
  readonly melodyMidi?: number;
  readonly melodyDegree: number;
  readonly noteOnset: boolean;
  readonly beatAccent: BeatAccent;
  readonly callout?: string;
}

const DEFAULT_GROOVE_TOKENS = ["B", ".", "t", "K", "B", ".", "t", ".", "B", ".", "t", "K", ".", "t", "B", "t"] as const;
const DEFAULT_SWING = 0.18;

function tokenizeBeatPattern(piece: Piece): { tokens: readonly string[]; swing: number } {
  const raw = piece.beat?.text?.trim();
  if (!raw) return { tokens: DEFAULT_GROOVE_TOKENS, swing: DEFAULT_SWING };
  const tokens = raw.replace(/\|/g, " ").split(/\s+/).filter(Boolean);
  return { tokens: tokens.length > 0 ? tokens : DEFAULT_GROOVE_TOKENS, swing: piece.beat?.swing ?? DEFAULT_SWING };
}

function sampleBeatAccent(piece: Piece, beat: number): BeatAccent {
  const { tokens, swing } = tokenizeBeatPattern(piece);
  const subPerBeat = 4;
  const totalSubs = tokens.length;
  const barPos = ((beat * subPerBeat) % totalSubs + totalSubs) % totalSubs;
  const baseIdx = Math.floor(barPos);
  const swingOffset = baseIdx % 2 === 1 ? swing * 0.5 : 0;
  const frac = barPos - baseIdx - swingOffset;
  if (frac < 0 || frac > 0.34) return null;
  const tok = tokens[baseIdx % totalSubs] ?? ".";
  if (tok === "B") return "kick";
  if (tok === "K") return "snare";
  if (tok === "t") return "hat";
  return null;
}

function midiToScaleDegree(midi: number, piece: Piece): number {
  const rootPc = KEYS[piece.key] ?? 7;
  const scale = SCALES[piece.mode] ?? SCALES.major;
  const rel = midi - (55 + (rootPc - 7));
  const oct = Math.floor(rel / 12);
  const pc = ((rel % 12) + 12) % 12;
  let bestDeg = 0, bestDist = 99;
  for (let i = 0; i < scale.length; i++) {
    const d = Math.abs(scale[i]! - pc);
    if (d < bestDist) { bestDist = d; bestDeg = i; }
  }
  const rawDeg = oct * 7 + bestDeg;
  return Math.max(0, Math.min(8, rawDeg % 9 === 0 && rawDeg > 0 ? 8 : rawDeg));
}

/** Extract active melody degree (`0..8`), note onset, and drum accent from the current `Piece` at `beat`. */
export function extractMelodyContext(piece: Piece, beat: number, active: boolean): MelodySignal {
  if (!active) return { melodyDegree: 0, noteOnset: false, beatAccent: null };
  let activeMidi: number | undefined;
  let bestStart = -1;
  let noteOnset = false;
  let callout: string | undefined;

  for (const track of piece.tracks) {
    for (const ev of track.events) {
      if (beat >= ev.beat - 0.02 && beat < ev.beat + Math.max(0.15, ev.beats)) {
        if (ev.beat >= bestStart) {
          bestStart = ev.beat;
          activeMidi = ev.midi;
          callout = ev.text;
        }
        if (beat - ev.beat >= -0.02 && beat - ev.beat <= 0.14) noteOnset = true;
      }
    }
  }
  const melodyDegree = activeMidi !== undefined ? midiToScaleDegree(activeMidi, piece) : 0;
  return { melodyMidi: activeMidi, melodyDegree, noteOnset, beatAccent: sampleBeatAccent(piece, beat), callout };
}
