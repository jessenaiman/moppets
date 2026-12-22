/**
 * Central Composition Root:
 * Instantiates browser WebAudio/MIDI/G2P adapters, injects them into `src/choir/` ports,
 * hydrates persisted user state, and binds runtime subscriptions after `await initChimera()`.
 */
import { audio, useAudio } from "../audio/audio.ts";
import { BrowserEnsembleAudioAdapter, BrowserLiveAudioAdapter } from "../audio/choirAudioAdapters.ts";
import { ensureLyricsLexicons, g2p, mandarin } from "../audio/g2p.ts";
import {
  ensureGmSynth,
  GM_INSTRUMENT_PRESETS,
  gmAllNotesOff,
  gmLiveNoteOff,
  gmLiveNoteOn,
} from "../audio/gmSynth.ts";
import { setG2pLoaderPort } from "../choir/chimera.ts";
import {
  BUILTIN_GM_ID,
  configureController,
  configureGmLivePort,
  controllerStore,
  handleControl,
  hydrateController,
} from "../choir/controller.ts";
import {
  configureEnsemble,
  ensembleStore,
  getOnScreenCastIds,
  loadPiece,
  play,
  rebuildSession,
  seek,
  setVoicesProvider,
  stop,
  syncEnsembleVoiceLevels,
} from "../choir/ensemble.ts";
import {
  configureLive,
  liveNoteOff,
  liveNoteOn,
  liveStore,
  resetLiveWorklet,
  setLiveVoice,
  setLiveWords,
  setMelodyEditHook,
  syncLiveEngineSpecs,
  syncLiveVoiceVolume,
} from "../choir/live.ts";
import {
  configureMoppetStore,
  handleMelodyStepEdit,
  hydrateMoppetStore,
  moppetStore,
  resolveValidLesson,
} from "../choir/store.ts";
import { configureVoiceLevels, hydrateVoiceLevels, voiceLevelsStore } from "../choir/voiceLevels.ts";
import { BrowserControllerAdapter } from "../ui/controllerAdapter.ts";
import { browserMidiDevicePort } from "../ui/midi.ts";
import { startMidiOutputStreamer } from "../ui/midiOut.ts";
import { BrowserSongRepository } from "../ui/songRepository.ts";
import { BrowserVoiceMixRepository } from "../ui/voiceMixRepository.ts";

let wired = false;

export interface WireAppOptions {
  readonly requestedLesson?: string | null;
}

export function wireApp(options: WireAppOptions = {}): void {
  if (wired) {
    if (options.requestedLesson) {
      const next = resolveValidLesson(options.requestedLesson);
      if (moppetStore.getState().lesson !== next) {
        moppetStore.getState().setLesson(next);
      }
    }
    return;
  }
  wired = true;

  const songRepository = new BrowserSongRepository();
  const voiceMixRepository = new BrowserVoiceMixRepository();
  const controllerAdapter = new BrowserControllerAdapter();
  const ensembleAudioAdapter = new BrowserEnsembleAudioAdapter();
  const liveAudioAdapter = new BrowserLiveAudioAdapter();

  setG2pLoaderPort({
    englishLoaded: () => g2p.loaded,
    mandarinLoaded: () => mandarin.loaded,
    loadEnglish: () => g2p.load(),
    loadMandarin: () => mandarin.load(),
    ensureLyricsLexicons: (piece) => ensureLyricsLexicons(piece),
  });

  configureMoppetStore({ storage: songRepository, exporter: songRepository });
  configureVoiceLevels(voiceMixRepository);
  configureEnsemble(ensembleAudioAdapter);
  configureLive(liveAudioAdapter);
  configureController({
    port: controllerAdapter,
    midi: browserMidiDevicePort,
    startAudio: async () => {
      await useAudio.getState().start();
      if (controllerStore.getState().midi.selectedOutputId === BUILTIN_GM_ID) {
        void ensureGmSynth();
      }
    },
  });
  configureGmLivePort({
    noteOn: (presetId, midi, velocity) => {
      const preset = GM_INSTRUMENT_PRESETS.find((p) => p.id === presetId) ?? GM_INSTRUMENT_PRESETS[0]!;
      gmLiveNoteOn(preset.channel, preset.program, Boolean(preset.isDrums), midi, velocity);
    },
    noteOff: (presetId, midi) => {
      const preset = GM_INSTRUMENT_PRESETS.find((p) => p.id === presetId) ?? GM_INSTRUMENT_PRESETS[0]!;
      gmLiveNoteOff(preset.isDrums ? 9 : preset.channel, midi);
    },
    allNotesOff: () => gmAllNotesOff(true),
  });

  syncLiveEngineSpecs();
  hydrateVoiceLevels();
  hydrateController();
  hydrateMoppetStore(options.requestedLesson);

  setVoicesProvider(() => moppetStore.getState().voices);
  const initial = moppetStore.getState();
  loadPiece(initial.piece);
  setLiveVoice(initial.voices[initial.selected]);
  setLiveWords(initial.piece, initial.voices[initial.selected].id);
  setMelodyEditHook(handleMelodyStepEdit);

  if (import.meta.env.DEV && typeof window !== "undefined") {
    (window as unknown as Record<string, unknown>).__MOPPET_LIVE_QA__ = {
      liveStore,
      liveNoteOn,
      liveNoteOff,
      resetLiveWorklet,
      startAudio: () => useAudio.getState().start(),
      ensembleStore,
      seek,
      play: (startSec = 0) => play(() => useAudio.getState().start(), startSec),
      stop,
      getOnScreenCastIds,
    };
  }

  void ensureLyricsLexicons(initial.piece)
    .then(() => {
      const cur = moppetStore.getState();
      setLiveWords(cur.piece, cur.voices[cur.selected].id);
    })
    .catch(() => undefined);

  moppetStore.subscribe((s, prev) => {
    const curVoice = s.voices[s.selected];
    const prevVoice = prev.voices[prev.selected];
    if (curVoice !== prevVoice) setLiveVoice(curVoice);
    if (s.piece !== prev.piece || s.selected !== prev.selected) {
      setLiveWords(s.piece, curVoice.id);
    }
  });

  voiceLevelsStore.subscribe(() => {
    syncEnsembleVoiceLevels();
    syncLiveVoiceVolume();
  });

  browserMidiDevicePort.onControl(handleControl);
  startMidiOutputStreamer();

  audio.onRebuilt(() => {
    resetLiveWorklet();
    void rebuildSession(() => useAudio.getState().start());
  });

  if (!g2p.loaded) {
    void g2p
      .load()
      .then(() => {
        const cur = moppetStore.getState();
        if (cur.piece.kind === "skit") cur.setLesson(cur.lesson);
        setLiveWords(cur.piece, cur.voices[cur.selected].id);
      })
      .catch(() => undefined);
  }
}
