import { articSpecs, getG2pLoader, hasHan, neutralArtic, vowelTargets } from "../chimera.ts";
import { singingSource } from "../character.ts";
import type { Piece } from "../music.ts";
import { sungSyllables } from "../plan.ts";
import { createStateBox } from "../stateBox.ts";
import type { MoppetVoice } from "../voices.ts";
import { LiveMoppetCoordinator } from "./coordinator.ts";
import { bodyName, KNOBS, MOUTH, PAD_VOWELS, type LiveMode, type LiveState, type MouthKey } from "./types.ts";

function modeMessage(mode: LiveMode): string {
  if (mode === "puppet") return "Perform: hold a key to voice your live mouth posture";
  if (mode === "words") return "CHIMERA Sing: each key sings the next syllable (overlap keys for legato)";
  if (mode === "edit") return "Step-edit: press a MIDI key to set the highlighted score note";
  return "";
}

export const liveStore = createStateBox<LiveState>((set, get) => ({
  mode: "words",
  mpe: true,
  last: "",
  mouth: Object.fromEntries(KNOBS.map(([k]) => [k, 0])),
  pose: null,
  syllables: [],
  words: [],
  next: 0,
  heldNotes: [],
  editIndex: 0,
  setCursor: (i) => {
    const clamped = Math.max(0, Math.min(Math.max(1, get().syllables.length) - 1, i));
    set({ next: clamped });
    liveSinger.post({ type: "cursor", index: clamped });
  },
  setEditIndex: (editIndex) => set({ editIndex: Math.max(0, editIndex) }),
  setMpe: (mpe) => { set({ mpe }); liveSinger.post({ type: "mpe", on: mpe }); },
  setMode: async (mode) => {
    liveSinger.stopAll();
    set({ mode, last: modeMessage(mode) });
    if (mode !== "off") {
      await liveSinger.ensureOutput();
      liveSinger.post({ type: "liveMode", mode: mode === "puppet" ? "puppet" : "sing" });
    }
    if (mode === "words" || mode === "edit") {
      await getG2pLoader().ensureLyricsLexicons(liveSinger.wordsOf?.piece).catch(() => undefined);
      if (liveSinger.wordsOf) setLiveWords(liveSinger.wordsOf.piece, liveSinger.wordsOf.id);
    }
  },
}));

const liveSinger = new LiveMoppetCoordinator(liveStore.getState, liveStore.setState);

export const syncLiveVoiceVolume = () => liveSinger.updateVolume();
export const resetLiveWorklet = () => liveSinger.disposeWorklet();

export function syncLiveEngineSpecs(): void {
  const specs = articSpecs();
  const neutral = neutralArtic();
  KNOBS.forEach(([k, label], i) => { MOUTH[i] = [k, specs[k].min, specs[k].max, label]; });
  liveStore.setState({ mouth: Object.fromEntries(KNOBS.map(([k]) => [k, neutral[k]])) });
}

export function setLiveVoice(v: MoppetVoice): void {
  if (liveSinger.voice && liveSinger.voice.id !== v.id) liveSinger.stopAll();
  liveSinger.voice = v;
  liveSinger.updateVolume();
  liveSinger.post({ type: "voice", body: v.body, size: v.size ?? 1, vibrato: v.vibrato, artic: { ...v.artic }, source: { ...singingSource(v.source) } });
}

function collectLyricLines(piece: Piece, id: string): string[] {
  const t = piece.tracks.find((x) => x.id === id && x.phrases?.length) ?? piece.tracks.find((x) => x.phrases?.length);
  if (t?.phrases) return [...t.phrases];
  const evTrack =
    piece.tracks.find((x) => x.id === id && x.events.some((ev) => ev.text && ev.text.trim() !== "-")) ??
    piece.tracks.find((x) => x.events.some((ev) => ev.text && ev.text.trim() !== "-"));
  const joined = evTrack?.events.map((ev) => ev.text?.trim() ?? "").filter((tok) => tok && tok !== "-" && tok !== "–").join(" ");
  return joined ? [joined] : [];
}

function parseLyricLine(line: string, lang: Piece["lang"]) {
  try {
    return sungSyllables(line, lang ?? "en");
  } catch {
    return line.split(/\s+/).map((w) => w.trim()).filter(Boolean).map((w) => ({
      text: w, onset: [], nucleus: { ipa: "ɑ", stress: 1 }, coda: [], wordEnd: true, phraseEnd: false,
    }));
  }
}

export function setLiveWords(piece: Piece, id: string): void {
  liveSinger.wordsOf = { piece, id };
  const lang = piece.lang ?? "en";
  const lines = collectLyricLines(piece, id);
  const loader = getG2pLoader();
  if ((lang === "en" && !loader.englishLoaded()) || (lines.some(hasHan) && !loader.mandarinLoaded())) {
    void loader.ensureLyricsLexicons(piece).then(() => {
      if (liveSinger.wordsOf?.piece === piece && liveSinger.wordsOf?.id === id) setLiveWords(piece, id);
    }).catch(() => undefined);
  }
  const parsed = lines.flatMap((line) => parseLyricLine(line, lang));
  liveStore.setState({ syllables: parsed, words: parsed.map((s) => (s.melisma ? "–" : s.text)), next: 0, editIndex: 0 });
  liveSinger.syncSyllablesToWorklet();
}

export function moveMouth(key: MouthKey, x: number): void {
  const [, lo, hi, label] = MOUTH.find((m) => m[0] === key)!;
  const n = +(lo + (hi - lo) * x).toFixed(3);
  liveStore.setState((s) => ({ mouth: { ...s.mouth, [key]: n }, last: `${label}: ${n}` }));
  liveSinger.post({ type: "mouth", values: { [key]: n } });
}

export function padVowel(i: number): void {
  const [ipa, label] = PAD_VOWELS[i] ?? [];
  const v = liveSinger.voice;
  if (!ipa || !v) return;
  const target = ipa === "m" ? { lipAp: 0, jaw: 0.3, velum: 1 } : { ...vowelTargets()[bodyName(v)]?.[ipa]?.artic, velum: 0.05 };
  liveStore.setState((s) => ({ mouth: { ...s.mouth, ...target }, last: `Mouth: "${label}"` }));
  liveSinger.post({ type: "mouth", values: target });
}

export const setLivePitchBend = (norm: number, channel = 0) => liveSinger.post({ type: "bend", channel, value: norm });
export const setLivePressure = (norm01: number, channel = 0) => liveSinger.post({ type: "pressure", channel, value: norm01 });
export const setLiveKeyPressure = (midi: number, norm01: number) => liveSinger.post({ type: "keyPressure", midi, value: norm01 });
export const setLiveSlide = (norm01: number, channel = 0) => liveSinger.post({ type: "slide", channel, value: norm01 });
export const auditionNote = (v: MoppetVoice, midi: number, text = "la", durationMs = 380, signal?: AbortSignal) =>
  liveSinger.audition(v, midi, text || "la", durationMs, signal);
export const liveNoteOn = (midi: number, velocity = 96, channel = 0) => {
  if (!liveSinger.voice || liveStore.getState().mode === "off") return false;
  void liveSinger.triggerNoteOn(midi, velocity, channel);
  return true;
};
export const liveNoteOff = (midi: number) => liveSinger.noteOff(midi);
export const liveBeatboxKey = (midi: number, velocity = 100, on = true) => liveSinger.beatKey(midi, velocity, on);
