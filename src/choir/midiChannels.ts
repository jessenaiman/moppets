/**
 * Instrumental MIDI stems are NEVER synthesized as fake CHIMERA vocal-tract syllables ("dum"/"da"/"wah").
 * Authentic Moppet vocal stems (`piece.tracks`) and authored mouth beatbox (`piece.beat`) run in CHIMERA;
 * real instrumental MIDI channels stream out over Standard Web MIDI Output (`src/ui/midiOut.ts`)
 * and Standard MIDI Files (`src/choir/midi.ts`).
 */
import type { Piece } from "./music.ts";
import type { CueConfig, SingerConfig } from "./singerCore.ts";
import type { MoppetVoice } from "./voices.ts";

export type MidiChannelStemSpec =
  | { kind: "singer"; voiceId: string; config: SingerConfig }
  | { kind: "cue"; voiceId: string; cue: CueConfig };

export function planMidiChannelStems(
  _piece: Piece,
  _voices: readonly MoppetVoice[],
  _sampleRate: number,
  _frames: number,
): MidiChannelStemSpec[] {
  return [];
}
