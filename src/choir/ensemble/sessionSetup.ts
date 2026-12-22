import type { ToSinger } from "../audioPorts.ts";
import { beatReady, parseBeat } from "../chimera.ts";
import { planMidiChannelStems } from "../midiChannels.ts";
import { extraStems, pieceGains } from "../mix.ts";
import type { Piece } from "../music.ts";
import { beatSeconds, LEAD_IN, planTrack } from "../plan.ts";
import { midiToHz, type CueConfig, type SingerConfig } from "../singerCore.ts";
import { createVocalTeleBuffer, type VocalTiming } from "../vocalTiming.ts";
import { MIX_LEVEL, type MoppetVoice } from "../voices.ts";
import type { RecordedStemBundle } from "./recordedStems.ts";
import type { Singer } from "./state.ts";

export interface SpawnFn {
  (index: number, cfg: SingerConfig | null, voice: MoppetVoice | null, pluck?: Float32Array, cue?: CueConfig): Singer;
}

export function spawnTrackSingers(
  piece: Piece,
  voices: MoppetVoice[],
  sampleRate: number,
  frames: number,
  hop: number,
  hopCount: number,
  recordedStems: RecordedStemBundle | null,
  vocalTiming: VocalTiming,
  spawn: SpawnFn,
): void {
  piece.tracks.forEach((track, i) => {
    const voice = voices.find((v) => v.id === track.id)!;
    const recordedPcm = recordedStems?.stems.get(track.id);
    if (recordedPcm) {
      spawn(i, null, voice, new Float32Array(recordedPcm));
      const recTiming = recordedStems!.timings.get(track.id);
      if (recTiming) vocalTiming.tracks[track.id] = recTiming;
      return;
    }
    const plan = track.events.length ? planTrack(track, piece, voice) : null;
    if (!plan) {
      spawn(i, null, voice, new Float32Array(frames));
      return;
    }
    const singer = spawn(
      i,
      {
        sampleRate, frames, hop, voice,
        gestures: plan.gestures, nasal: plan.nasal, speech: piece.kind === "skit",
        firstF0: midiToHz(plan.firstMidi), brightnessEvents: plan.brightnessEvents,
        actingEvents: plan.actingEvents,
      },
      voice,
    );
    const buf = createVocalTeleBuffer(hopCount);
    singer.nativeTele = buf;
    vocalTiming.tracks[track.id] = buf;
  });
}

export function spawnAccompanimentStems(
  piece: Piece,
  voices: MoppetVoice[],
  sampleRate: number,
  frames: number,
  hop: number,
  nextIndex: () => number,
  spawn: SpawnFn,
): void {
  for (const chStem of planMidiChannelStems(piece, voices, sampleRate, frames)) {
    const idx = nextIndex();
    if (chStem.kind === "singer") spawn(idx, chStem.config, null);
    else spawn(idx, null, null, undefined, chStem.cue);
  }
  for (const e of extraStems(piece)) {
    const index = nextIndex();
    if (e === "beat") {
      const b = piece.beat!;
      const ready = { ...beatReady({ female: 0, child: 0 }) } as Record<string, number>;
      spawn(index, null, null, undefined, {
        sampleRate, frames, hop,
        beat: { steps: parseBeat(b.text), notes: b.notes, bpm: piece.bpm, swing: b.swing, startSeconds: LEAD_IN, ready },
      });
    } else {
      const calls = (piece.cameos ?? [])
        .filter((c) => c.creature === e)
        .map((c) => ({ id: c.call, seconds: LEAD_IN + c.beat * beatSeconds(piece) }));
      spawn(index, null, null, undefined, {
        sampleRate, frames, hop, creature: { id: e, calls },
      });
    }
  }
}

export function computeMixPlan(
  piece: Piece,
  sampleRate: number,
  hasRecordedStems: boolean,
  recordedStems: RecordedStemBundle | null,
) {
  const effectiveLevels = hasRecordedStems
    ? Object.fromEntries(piece.tracks.map((t) => [t.id, recordedStems!.stems.has(t.id) ? 1.0 : (MIX_LEVEL[t.id] ?? 1)]))
    : MIX_LEVEL;
  return pieceGains(piece, sampleRate, LEAD_IN + piece.tracks.length * 20 * beatSeconds(piece), effectiveLevels);
}

export function buildWorkerInit(
  module: WebAssembly.Module | null,
  port: MessagePort,
  voiceIndex: number,
  config: SingerConfig | null,
  cue: CueConfig | undefined,
  pluck: Float32Array | undefined,
  sampleRate: number,
  paced: boolean,
  lookahead: number,
): ToSinger {
  return { type: "init", module: config || cue ? module : null, port, voiceIndex, config, cue, pluck, sampleRate, paced, lookahead };
}
