import type { BandChannelSpec, BandId, BandNote, BandPart, BeatNote, Piece } from "../musicTypes.ts";

export type { BandChannelSpec, BandId, BandPart };

export const BAND_SETUP: Record<BandId, BandChannelSpec> = {
  bass: { program: 33, channel: 10, name: "Bass", voiceId: "gruff", syllable: "dum", maxVoices: 1, gain: 0.38 },
  keys: { program: 4, channel: 11, name: "Electric piano", voiceId: "clacker", syllable: "da", maxVoices: 1, gain: 0.2 },
  drums: { program: 0, channel: 9, name: "Drum kit", voiceId: "click", syllable: "B", maxVoices: 1, gain: 0.12 },
  guitar: { program: 29, channel: 12, name: "Guitar", voiceId: "fuzz", syllable: "wah", maxVoices: 1, gain: 0.24 },
  arp: { program: 80, channel: 13, name: "Synth", voiceId: "zap", syllable: "zee", maxVoices: 1, gain: 0.19 },
  xylophone: { program: 13, channel: 14, name: "Xylophone", voiceId: "moonbell", syllable: "ting", maxVoices: 1, gain: 0.18 },
};

let enabled = false;
export function setBandEnabled(on: boolean): void { enabled = on; }

export function bandFor(piece: Piece): BandPart[] {
  if (!enabled || piece.kind === "skit") return [];
  return piece.band ?? [];
}

export function authoredBandParts(piece: Piece): BandPart[] {
  if (piece.kind === "skit") return [];
  return piece.band ?? [];
}

export interface AccompanimentVocalLane {
  voiceId: string;
  syllable: string;
  channel: number;
  program: number;
  gain: number;
  notes: BandNote[];
}

export function accompanimentChannels(_piece: Piece): { vocalLanes: AccompanimentVocalLane[]; drumNotes: BeatNote[] } {
  return { vocalLanes: [], drumNotes: [] };
}
