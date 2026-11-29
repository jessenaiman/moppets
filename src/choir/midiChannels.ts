/**
 * Pure Path B MIDI-channel -> CHIMERA physical voice & beatbox stem planner.
 * Every MIDI channel is rendered by CHIMERA's own WASM airway (`SingerCore` or `CueCore`),
 * shared identically by live playback (`ensemble.ts`) and offline WAV renders (`choir-render.ts`).
 */
import { beatReady } from "@chimera/wasm/engine.ts";
import { accompanimentChannels } from "./band.ts";
import type { Piece, ScoreEvent, Track } from "./music.ts";
import { LEAD_IN, planTrack } from "./plan.ts";
import { hopFor, midiToHz, type CueConfig, type SingerConfig } from "./singerCore.ts";
import type { MoppetVoice } from "./voices.ts";

export type MidiChannelStemSpec =
  | { kind: "singer"; voiceId: string; config: SingerConfig }
  | { kind: "cue"; voiceId: string; cue: CueConfig };

export function planMidiChannelStems(
  piece: Piece,
  voices: readonly MoppetVoice[],
  sampleRate: number,
  frames: number,
): MidiChannelStemSpec[] {
  const { vocalLanes, drumNotes } = accompanimentChannels(piece);
  const hop = hopFor(sampleRate);
  const out: MidiChannelStemSpec[] = [];

  for (const lane of vocalLanes) {
    const voice = voices.find((v) => v.id === lane.voiceId) ?? voices[0];
    if (!voice || !lane.notes.length) continue;
    const events: ScoreEvent[] = lane.notes.map((n) => ({
      beat: n.beat,
      beats: n.beats,
      midi: n.midi,
      vel: n.vel,
      text: lane.syllable,
    }));
    const track: Track = { id: lane.voiceId, channel: lane.channel, program: lane.program, events };
    const plan = planTrack(track, piece, voice);
    out.push({
      kind: "singer",
      voiceId: lane.voiceId,
      config: {
        sampleRate,
        frames,
        hop,
        voice,
        gestures: plan.gestures,
        nasal: lane.syllable === "bom",
        speech: false,
        firstF0: midiToHz(plan.firstMidi),
      },
    });
  }

  if (drumNotes.length > 0) {
    out.push({
      kind: "cue",
      voiceId: "click",
      cue: {
        sampleRate,
        frames,
        hop,
        beat: {
          steps: [],
          notes: drumNotes,
          bpm: piece.bpm,
          swing: piece.beat?.swing ?? 0,
          startSeconds: LEAD_IN,
          ready: { ...beatReady({ female: 0, child: 0 }) } as Record<string, number>,
        },
      },
    });
  }

  return out;
}
