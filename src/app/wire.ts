/**
 * Central Composition Root (`S-9` / `S-10`):
 * Instantiates outer-circle browser/WebAudio/MIDI/G2P adapters, injects them into `src/choir/`
 * ports, hydrates persisted user state, and binds cross-module runtime subscriptions explicitly
 * after `await initChimera()`—keeping every `src/choir/` module 100% pure on import.
 */
import { audio, useAudio } from "../audio/audio.ts";
import { BrowserEnsembleAudioAdapter, BrowserLiveAudioAdapter } from "../audio/choirAudioAdapters.ts";
import { PlaySpatialAudioAdapter } from "../audio/playSpatialAudioAdapter.ts";
import { zoneAcousticsBus } from "../audio/zoneAcousticsBus.ts";
import { ensureLyricsLexicons, g2p, mandarin } from "../audio/g2p.ts";
import { setG2pLoaderPort } from "../choir/chimera.ts";
import {
  configureController,
  controllerStore,
  handleControl,
  hydrateController,
} from "../choir/controller.ts";
import {
  configureEnsemble,
  ensembleStore,
  loadPiece,
  play,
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
import { setStageActionSink } from "../choir/stageActionBus.ts";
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
import { BrowserSongRepository } from "../ui/songRepository.ts";
import { BrowserVoiceMixRepository } from "../ui/voiceMixRepository.ts";

import { useLocalStageBlocking } from "../stage/localStageBlockingStore.ts";
import { useStageView } from "../stage/stageViewStore.ts";
import { useStageWorld } from "../stage/stageWorldStore.ts";
import { playStudioController } from "../play/playStudioController.ts";
import { parseSavedStages, serializeSavedStages } from "../play/playStagePresets.ts";
import type { PlacedPerformanceStage } from "../play/playStudioTypes.ts";

const SAVED_STAGES_STORAGE_KEY = "moppet-choir:saved-stages:v1";

const applyStageToEditorStores = (stage: PlacedPerformanceStage): void => {
  const songTitle = moppetStore.getState().piece.title;
  const blocking = useLocalStageBlocking.getState();
  for (const mark of stage.actorMarks) {
    blocking.setPerformerMark(
      songTitle,
      mark.castId,
      { baseX: mark.x, baseZ: mark.z, rotY: mark.facingYaw, onRiser: false },
      { baseX: mark.x, baseZ: mark.z, onRiser: false },
    );
  }
  blocking.setBroadcastMic(songTitle, {
    x: stage.centerX,
    z: stage.centerZ + Math.min(1.1, stage.radius * 0.55),
    scale: 1,
  });
  useStageWorld.getState().setWorld(stage.locationId);
  const view = useStageView.getState();
  view.setSheetOnly(false);
  view.setVariableStageEnabled(false);
  view.setCapturedStage(stage);
  view.setCaptionMode("subtitles");
  view.setCameraMode(stage.shotPreset);
};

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
  const playSpatialAudioAdapter = new PlaySpatialAudioAdapter(liveAudioAdapter);
  // Clear any legacy probe wiring no longer needed with direct WebGL2 rendering.
  playStudioController.configurePorts({
    vocalCuePort: playSpatialAudioAdapter,
    bookmarkStorage: {
      loadStages() {
        if (typeof window === "undefined") return [];
        try {
          return parseSavedStages(window.localStorage.getItem(SAVED_STAGES_STORAGE_KEY));
        } catch {
          return [];
        }
      },
      saveStages(stages) {
        if (typeof window === "undefined") return;
        try {
          window.localStorage.setItem(SAVED_STAGES_STORAGE_KEY, serializeSavedStages(stages));
        } catch {
          // ignore storage quota errors
        }
      },
    },
    editorHandoff: {
      openStageInEditor(stage) {
        applyStageToEditorStores(stage);
        if (typeof window !== "undefined") {
          const nextUrl = `/?editor=1&world=${encodeURIComponent(stage.locationId)}&stage=${encodeURIComponent(stage.id)}`;
          window.history.pushState(null, "", nextUrl);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
      },
    },
  });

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
    startAudio: () => useAudio.getState().start(),
  });

  syncLiveEngineSpecs();
  hydrateVoiceLevels();
  hydrateController();
  hydrateMoppetStore(options.requestedLesson);

  setVoicesProvider(() => moppetStore.getState().voices);
  const initial = moppetStore.getState();
  loadPiece(initial.piece);
  playStudioController.dispatch({ type: "setActiveSong", songId: initial.lesson });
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
    };
  }
  void ensureLyricsLexicons(initial.piece)
    .then(() => {
      const cur = moppetStore.getState();
      setLiveWords(cur.piece, cur.voices[cur.selected].id);
    })
    .catch(() => undefined);

  const hydratedStages = playStudioController.hydrateSavedStagesFromPort();
  if (typeof window !== "undefined") {
    const qStage = new URLSearchParams(window.location.search).get("stage");
    if (qStage) {
      const found = hydratedStages.find((s) => s.id === qStage);
      if (found) {
        playStudioController.dispatch({ type: "activateSavedStage", stageId: found.id });
        if (!new URLSearchParams(window.location.search).has("play")) {
          applyStageToEditorStores(found);
        }
      }
    }
  }

  moppetStore.subscribe((s, prev) => {
    const curVoice = s.voices[s.selected];
    const prevVoice = prev.voices[prev.selected];
    if (curVoice !== prevVoice) setLiveVoice(curVoice);
    if (s.piece !== prev.piece || s.selected !== prev.selected) {
      setLiveWords(s.piece, curVoice.id);
    }
    if (s.lesson !== prev.lesson) {
      playStudioController.dispatch({ type: "setActiveSong", songId: s.lesson });
    }
  });

  // Sync zone room acoustics across both Stage Editor world selection & custom map-placed stages (`S-29`)
  zoneAcousticsBus.setZone(useStageWorld.getState().world);
  useStageWorld.subscribe((s) => {
    const cap = useStageView.getState().capturedStage;
    zoneAcousticsBus.setZone(s.world, cap && cap.locationId === s.world ? cap.acoustics : undefined);
  });
  useStageView.subscribe((s, prev) => {
    if (s.capturedStage !== prev.capturedStage) {
      const curWorld = useStageWorld.getState().world;
      zoneAcousticsBus.setZone(
        curWorld,
        s.capturedStage && s.capturedStage.locationId === curWorld ? s.capturedStage.acoustics : undefined,
      );
    }
  });

  voiceLevelsStore.subscribe(() => {
    syncEnsembleVoiceLevels();
    syncLiveVoiceVolume();
  });

  browserMidiDevicePort.onControl(handleControl);
  setStageActionSink((patch) => controllerStore.setState(patch));

  audio.onRebuilt(() => {
    resetLiveWorklet();
    const ens = ensembleStore.getState();
    if (ens.status === "paused" || ens.status === "playing" || ens.status === "buffering") {
      const resumeSec = ens.time;
      stop();
      if (resumeSec >= 0) {
        void play(() => useAudio.getState().start(), resumeSec);
      }
    }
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
