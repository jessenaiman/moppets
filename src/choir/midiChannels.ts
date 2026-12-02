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
    const baseVoice = voices.find((v) => v.id === lane.voiceId) ?? voices[0];
    if (!baseVoice || !lane.notes.length) continue;
    // Shape instrumental MIDI stems (`band bass` on Gruff, `band keys` on Clacker,
    // `band guitar` on Fuzz as 90s SoundCanvas overdrive guitar, `band arp` on Zap as 90s synth).
    const isBass = lane.program === 33 || lane.channel === 10;
    const isGuitar = lane.program === 29 || lane.channel === 12;
    const isSynth = lane.program === 80 || lane.channel === 13;
    const instrumentVoice: MoppetVoice = isGuitar
      ? {
          ...baseVoice,
          // 90s SoundCanvas "trying-so-hard-to-sound-real" overdrive guitar: twangy epilarynx bite + delayed mod vibrato
          vibrato: 18,
          artic: { ...baseVoice.artic, epilarynx: 0.52, larynx: 0.18 },
          source: {
            ...baseVoice.source,
            glide: 0.008,
            drift: 0.25,
            tension: 0.68,
            roughness: 0.22,
            breathiness: 0.03,
            brightness: 0.72,
          },
        }
      : isSynth
        ? {
            ...baseVoice,
            // 90s Polysynth / Lead arpeggiator: ultra-crisp step glide + bright resonant upper harmonics
            vibrato: 6,
            artic: { ...baseVoice.artic, epilarynx: 0.38, larynx: 0.12 },
            source: {
              ...baseVoice.source,
              glide: 0.005,
              drift: 0.15,
              tension: 0.64,
              roughness: 0.10,
              breathiness: 0.02,
              brightness: 0.82,
            },
          }
        : isBass
          ? {
              ...baseVoice,
              vibrato: 0,
              source: {
                ...baseVoice.source,
                glide: 0.009,
                drift: 0.2,
                tension: 0.52,
                roughness: 0.06,
                breathiness: 0.04,
                brightness: 0.26,
              },
            }
          : {
              ...baseVoice,
              vibrato: 0,
              source: {
                ...baseVoice.source,
                glide: 0.012,
                drift: 0.3,
                roughness: Math.min(0.06, baseVoice.source.roughness ?? 0.03),
                breathiness: Math.min(0.08, baseVoice.source.breathiness ?? 0.04),
              },
            };
    const events: ScoreEvent[] = lane.notes.map((n) => ({
      beat: n.beat,
      beats: n.beats,
      midi: n.midi,
      vel: n.vel,
      text: lane.syllable,
    }));
    const guitarBends = isGuitar
      ? lane.notes
          .filter((n) => n.beats >= 0.5)
          .flatMap((n) => [
            { beat: n.beat, value: -0.18 },
            { beat: n.beat + 0.12, value: 0 },
          ])
      : undefined;
    const track: Track = {
      id: lane.voiceId,
      channel: lane.channel,
      program: lane.program,
      ...(guitarBends?.length ? { midiExpression: { bends: guitarBends } } : {}),
      events,
    };
    const plan = planTrack(track, piece, instrumentVoice);
    out.push({
      kind: "singer",
      voiceId: lane.voiceId,
      config: {
        sampleRate,
        frames,
        hop,
        voice: instrumentVoice,
        gestures: plan.gestures,
        nasal: lane.syllable === "bom",
        speech: false,
        firstF0: midiToHz(plan.firstMidi),
        brightnessEvents: plan.brightnessEvents,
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
