/**
 * The Moppets' state barrel (`src/choir/store/` splits slices <= 250 LOC, <= 60 LOC/fn).
 */
import { DEFAULT_INVENTION, type Piece } from "./music.ts";
import { createStateBox } from "./stateBox.ts";
import { createLessonActions } from "./store/lessonActions.ts";
import { createNoteActions } from "./store/noteActions.ts";
import { createSongActions } from "./store/songActions.ts";
import { ports, SCHOOL_BPM, type MoppetState } from "./store/types.ts";
import { CAST as defaults, type MoppetVoice } from "./voices.ts";

export { configureMoppetStore, type Lesson, type MoppetState, type TempoScale } from "./store/types.ts";
export { resolveValidLesson } from "./store/helpers.ts";
export { handleMelodyStepEdit, hydrateMoppetStore } from "./store/hydrate.ts";

const initialPiece: Piece = {
  kind: "motesong",
  title: "",
  description: "",
  key: "D",
  mode: "major",
  bpm: SCHOOL_BPM,
  beats: 4,
  chords: [],
  tracks: [],
};

export const moppetStore = createStateBox<MoppetState>((set, get) => ({
  voices: structuredClone(defaults) as MoppetVoice[],
  selected: 0,
  lesson: "tabby-solo",
  piece: initialPiece,
  recordedPiece: null,
  progression: DEFAULT_INVENTION.progression,
  groove: DEFAULT_INVENTION.groove,
  palette: DEFAULT_INVENTION.palette,
  soul: DEFAULT_INVENTION.soul,
  key: "D",
  mode: "major",
  bpm: SCHOOL_BPM,
  baseBpm: initialPiece.bpm,
  tempoScale: 1,
  repeats: 2,
  roundLyrics: "jam",
  freshRound: null,
  freshSkit: null,
  songEdits: {},
  band: true,
  studio404: true,
  seed: 404,
  status: "",
  ...createSongActions(set, get),
  ...createLessonActions(set, get),
  ...createNoteActions(set, get),
}));

ports.getState = moppetStore.getState;
ports.setState = moppetStore.setState;
