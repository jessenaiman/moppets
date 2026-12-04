/**
 * Pure Path B MIDI-channel -> CHIMERA physical voice & beatbox stem planner.
 * Every MIDI channel is rendered by CHIMERA's own WASM airway (`SingerCore` or `CueCore`),
 * shared identically by live playback (`ensemble.ts`) and offline WAV renders (`choir-render.ts`).
 */
import { beatReady } from "./chimera.ts";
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
            // 80s/90s Polysynth Lead: crisp step glide + bright resonant upper harmonics
            vibrato: 10,
            artic: { ...baseVoice.artic, epilarynx: 0.44, larynx: 0.14 },
            source: {
              ...baseVoice.source,
              glide: 0.004,
              drift: 0.14,
              tension: 0.68,
              roughness: 0.12,
              breathiness: 0.02,
              brightness: 0.88,
            },
          }
        : isBass
          ? {
              ...baseVoice,
              // Punchy 80s analog synth bass: tight attack + resonant mid-low growl
              vibrato: 0,
              artic: { ...baseVoice.artic, epilarynx: 0.34, larynx: 0.12 },
              source: {
                ...baseVoice.source,
                glide: 0.004,
                drift: 0.12,
                tension: 0.64,
                roughness: 0.08,
                breathiness: 0.02,
                brightness: 0.42,
              },
            }
          : {
              ...baseVoice,
              // Snappy 90s retro clav / electric piano
              vibrato: 0,
              artic: { ...baseVoice.artic, epilarynx: 0.28, larynx: 0.1 },
              source: {
                ...baseVoice.source,
                glide: 0.004,
                drift: 0.18,
                tension: 0.60,
                roughness: Math.min(0.08, baseVoice.source.roughness ?? 0.04),
                breathiness: Math.min(0.04, baseVoice.source.breathiness ?? 0.02),
                brightness: 0.68,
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
        recordTelemetry: false,
        compactRests: true,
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
