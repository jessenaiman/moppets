/**
 * Live Moppet singing, puppeteer mouth control, and Beatbox pads (`S-18`):
 * Delegates real-time note legato, melisma, held-key stack glides, velocity breath scaling,
 * word-final codas, and MPE Lower Zone expression directly to CHIMERA's zero-allocation Rust
 * `Singer` inside `MoppetHandle` (`crates/moppet-wasm/src/lib.rs` + `src/worklet/live.ts`).
 */
import type { Syllable } from "@chimera/wasm/types.ts";
import type { TelemetryMessage } from "@chimera/worklet/protocol.ts";
import {
  articSpecs,
  beatReady,
  getG2pLoader,
  hasHan,
  neutralArtic,
  vowelTargets,
} from "./chimera.ts";
import type { FromLive, LiveAudioPort, LiveWorkletHandle, ToLive } from "./audioPorts.ts";
import { beatAccent, drumPad, HUM_DOWN, HUM_FROM } from "./band.ts";
import { singingSource } from "./character.ts";
import type { Piece } from "./music.ts";
import { sungSyllables } from "./plan.ts";
import { poseFromArtic, SILENT_POSE, type Pose } from "./pose.ts";
import { midiToHz } from "./singerCore.ts";
import { createStateBox } from "./stateBox.ts";
import { voiceLevel } from "./voiceLevels.ts";
import { MIX_LEVEL, type MoppetVoice } from "./voices.ts";

export type LiveMode = "off" | "puppet" | "words" | "edit";

const KNOBS = [
  ["jaw", "Jaw open"],
  ["tbX", "Tongue back ↔ front"],
  ["tbY", "Tongue low ↔ high"],
  ["lipAp", "Lips open"],
  ["lipProt", "Lips round"],
  ["velum", "Nose"],
  ["ttY", "Tongue tip up"],
  ["labiodental", "Lip to teeth (f, v)"],
] as const;

export type MouthKey = (typeof KNOBS)[number][0];
export const MOUTH: [MouthKey, number, number, string][] = KNOBS.map(
  ([k, label]) => [k, -1, 1, label],
);

export const PAD_VOWELS = [
  ["i", "ee"],
  ["ɛ", "eh"],
  ["a", "ah"],
  ["ɔ", "aw"],
  ["o", "oh"],
  ["u", "oo"],
  ["ʌ", "uh"],
  ["m", "mm"],
] as const;

const AH: Syllable = {
  text: "ah",
  onset: [],
  nucleus: { ipa: "ɑ", stress: 1 },
  coda: [],
  wordEnd: true,
  phraseEnd: false,
};

const HUM_TAG = 9001;
const HUM_LEN = 3600;
const BEAT_HIT_LEN = 0.18;

const bodyName = (v: MoppetVoice) =>
  v.body.child > 0.5 ? "child" : v.body.female > 0.5 ? "female" : "male";

export interface LiveState {
  mode: LiveMode;
  mpe: boolean;
  last: string;
  mouth: Partial<Record<MouthKey, number>>;
  pose: FromLive | null;
  syllables: Syllable[];
  words: string[];
  next: number;
  heldNotes: number[];
  editIndex: number;
  setCursor: (i: number) => void;
  setEditIndex: (i: number) => void;
  setMpe: (on: boolean) => void;
  setMode: (m: LiveMode) => Promise<void>;
}

type MelodyEditHook = (midi: number, index: number) => { nextIndex: number; label: string } | null;
let melodyEditHook: MelodyEditHook | null = null;
export function setMelodyEditHook(fn: MelodyEditHook | null): void {
  melodyEditHook = fn;
}

type StaffMidiHook = (midi: number, velocity: number) => boolean;
let staffMidiHook: StaffMidiHook | null = null;
export function setStaffMidiHook(fn: StaffMidiHook | null): void {
  staffMidiHook = fn;
}
export function offerStaffMidi(midi: number, velocity: number): boolean {
  return staffMidiHook ? staffMidiHook(midi, velocity) : false;
}

let liveAudioPort: LiveAudioPort | null = null;
export function configureLive(port: LiveAudioPort): void {
  liveAudioPort = port;
}

/** Thin main-thread coordinator driving the AudioWorklet's Rust `MoppetHandle` (`Singer` + MPE). */
class LiveMoppetCoordinator {
  voice: MoppetVoice | null = null;
  wordsOf: { piece: Piece; id: string } | null = null;
  latestPose: FromLive | null = null;
  private handle: LiveWorkletHandle | null = null;
  private openingPromise: Promise<LiveWorkletHandle> | null = null;
  private activeVoiceKey = "";
  private keys: number[] = [];
  private beatboxReadyActive = false;
  private beatHums: { midi: number; pitch: number; accent: number }[] = [];
  private auditionMidi: number | null = null;
  private auditionTimer?: ReturnType<typeof setTimeout>;
  private auditionAbortCleanup?: () => void;

  updateVolume(): void {
    if (this.voice && liveAudioPort) {
      liveAudioPort.setGain((MIX_LEVEL[this.voice.id] ?? 1) * voiceLevel(this.voice.id));
    }
  }

  async ensureOutput(): Promise<void> {
    if (!liveAudioPort) return;
    await liveAudioPort.ensureOutput();
    this.updateVolume();
  }

  syncSyllablesToWorklet(): void {
    if (!this.handle || this.auditionMidi !== null) return;
    const st = liveStore.getState();
    const syls = st.syllables.length ? st.syllables : [AH];
    this.handle.postMessage({ type: "syllables", syllables: syls });
    this.handle.postMessage({ type: "cursor", index: st.next });
  }

  async ensureWorklet(v: MoppetVoice): Promise<LiveWorkletHandle> {
    if (!liveAudioPort) throw new Error("Live audio port not configured");
    await this.ensureOutput();
    const key = [
      v.id,
      v.body.female.toFixed(3),
      v.body.child.toFixed(3),
      (v.size ?? 1).toFixed(3),
      v.vibrato,
      v.artic.larynx.toFixed(3),
      v.artic.epilarynx.toFixed(3),
      v.artic.ventricular.toFixed(3),
      v.artic.root.toFixed(3),
    ].join(":");
    if (!this.handle) {
      if (!this.openingPromise) {
        const st = liveStore.getState();
        this.openingPromise = liveAudioPort
          .openWorklet(
            v,
            { ...singingSource(v.source) },
            st.mode === "puppet" ? (st.mouth as Record<string, number>) : null,
            (pose) => {
              this.latestPose = pose;
              liveStore.setState((cur) => ({
                pose,
                ...(this.auditionMidi === null &&
                cur.mode === "words" &&
                cur.syllables.length > 0 &&
                pose.cursor !== cur.next
                  ? { next: pose.cursor % cur.syllables.length }
                  : {}),
              }));
            },
          )
          .then((handle) => {
            const curSt = liveStore.getState();
            this.handle = handle;
            this.activeVoiceKey = key;
            handle.postMessage({ type: "mpe", on: curSt.mpe });
            handle.postMessage({ type: "liveMode", mode: curSt.mode === "puppet" ? "puppet" : "sing" });
            this.syncSyllablesToWorklet();
            return handle;
          })
          .finally(() => {
            this.openingPromise = null;
          });
      }
      const handle = await this.openingPromise;
      if (this.activeVoiceKey !== key) {
        this.activeVoiceKey = key;
        handle.postMessage({
          type: "voice",
          body: v.body,
          size: v.size ?? 1,
          vibrato: v.vibrato,
          artic: { ...v.artic },
          source: { ...singingSource(v.source) },
        });
      }
      return handle;
    } else if (this.activeVoiceKey !== key) {
      const st = liveStore.getState();
      this.activeVoiceKey = key;
      this.handle.postMessage({
        type: "voice",
        body: v.body,
        size: v.size ?? 1,
        vibrato: v.vibrato,
        artic: { ...v.artic },
        source: { ...singingSource(v.source) },
      });
      if (st.mode === "puppet") {
        this.handle.postMessage({ type: "mouth", values: st.mouth as Record<string, number> });
      }
      this.syncSyllablesToWorklet();
    }
    return this.handle;
  }

  disposeWorklet(): void {
    if (!this.handle) return;
    this.handle.dispose();
    this.handle = null;
    this.activeVoiceKey = "";
  }

  post(msg: ToLive): void {
    this.handle?.postMessage(msg);
  }

  private disarmBeatbox(v: MoppetVoice): void {
    if (!this.beatboxReadyActive) return;
    this.beatboxReadyActive = false;
    this.post({ type: "closeMic", on: false });
    this.post({ type: "mouth", values: { ...v.artic } });
  }

  private clearAudition(restore = true): void {
    clearTimeout(this.auditionTimer);
    this.auditionTimer = undefined;
    this.auditionAbortCleanup?.();
    this.auditionAbortCleanup = undefined;
    if (this.auditionMidi !== null) {
      const midi = this.auditionMidi;
      this.auditionMidi = null;
      this.post({ type: "noteOff", midi });
      if (restore) {
        const st = liveStore.getState();
        this.post({ type: "liveMode", mode: st.mode === "puppet" ? "puppet" : "sing" });
        this.syncSyllablesToWorklet();
      }
    }
  }

  async triggerNoteOn(midi: number, velocity = 96, channel = 0): Promise<void> {
    const st = liveStore.getState();
    const v = this.voice;
    if (!v || st.mode === "off") return;

    this.clearAudition(true);
    const ch = Math.max(0, Math.min(15, channel));
    this.keys = this.keys.filter((k) => k !== midi).concat(midi);
    liveStore.setState({ heldNotes: [...this.keys] });

    if (st.mode === "edit") {
      const edit = melodyEditHook?.(midi, st.editIndex);
      const word = st.words[st.editIndex % Math.max(1, st.words.length)] ?? "la";
      liveStore.setState({
        editIndex: edit?.nextIndex ?? st.editIndex + 1,
        last: edit?.label ?? `MIDI ${midi}`,
      });
      await this.audition(v, midi, word, 320);
      return;
    }

    const coldStart = !this.handle;
    const handle = await this.ensureWorklet(v);
    const releasedDuringBoot = !this.keys.includes(midi);
    if (releasedDuringBoot && !coldStart) return;
    this.disarmBeatbox(v);

    if (st.mode === "puppet") {
      handle.postMessage({ type: "liveMode", mode: "puppet" });
      handle.postMessage({ type: "mouth", values: liveStore.getState().mouth as Record<string, number> });
      handle.postMessage({ type: "noteOn", midi, velocity, channel: ch });
      liveStore.setState({ last: `Live Perform · MIDI ${midi}` });
      if (releasedDuringBoot) {
        setTimeout(() => {
          if (!this.keys.includes(midi)) this.post({ type: "noteOff", midi });
        }, 160);
      }
      return;
    }

    const curSt = liveStore.getState();
    const syls = curSt.syllables.length ? curSt.syllables : [AH];
    const i = curSt.next % syls.length;
    const syl = syls[i]!;
    liveStore.setState({
      next: (i + 1) % syls.length,
      last: `"${syl.text}" · MIDI ${midi}`,
    });
    handle.postMessage({ type: "liveMode", mode: "sing" });
    handle.postMessage({ type: "noteOn", midi, velocity, channel: ch });
    if (releasedDuringBoot) {
      setTimeout(() => {
        if (!this.keys.includes(midi)) this.post({ type: "noteOff", midi });
      }, 160);
    }
  }

  noteOff(midi: number): boolean {
    const had = this.keys.includes(midi);
    this.keys = this.keys.filter((k) => k !== midi);
    liveStore.setState({ heldNotes: [...this.keys] });
    if (!had) return false;
    this.post({ type: "noteOff", midi });
    if (!this.keys.length) {
      this.latestPose = null;
      liveStore.setState({ pose: null });
    }
    return true;
  }

  stopAll(): void {
    this.clearAudition(false);
    this.keys = [];
    if (this.beatHums.length) {
      this.beatHums = [];
      this.post({ type: "release", tag: HUM_TAG });
    }
    this.post({ type: "stopAll" });
    this.latestPose = null;
    liveStore.setState({ heldNotes: [], pose: null });
  }

  async audition(
    v: MoppetVoice,
    midi: number,
    text = "la",
    durationMs = 380,
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) return;
    this.stopAll();
    this.voice = v;
    this.updateVolume();
    const handle = await this.ensureWorklet(v);
    if (signal?.aborted) return;
    this.disarmBeatbox(v);

    const syl = sungSyllables(text)[0] ?? AH;
    this.auditionMidi = midi;
    handle.postMessage({ type: "liveMode", mode: "sing" });
    handle.postMessage({ type: "syllables", syllables: [syl] });
    handle.postMessage({ type: "noteOn", midi, velocity: 96, channel: 0 });

    const endAudition = () => {
      if (this.auditionMidi !== midi) return;
      this.clearAudition(true);
      this.latestPose = null;
      liveStore.setState({ pose: null });
    };

    if (signal) {
      signal.addEventListener("abort", endAudition, { once: true });
      this.auditionAbortCleanup = () => signal.removeEventListener("abort", endAudition);
    } else {
      this.auditionTimer = setTimeout(endAudition, Math.max(80, durationMs));
    }
  }

  get activePitch(): number | undefined {
    const p = this.latestPose;
    if (p && p.sounding >= 0) return p.sounding;
    if (this.auditionMidi !== null) return this.auditionMidi;
    if (this.keys.length > 0) return this.keys[this.keys.length - 1];
    return this.beatHums[this.beatHums.length - 1]?.pitch;
  }

  beatKey(midi: number, velocity: number, on: boolean): string | null {
    const accent = beatAccent(velocity);
    const v = this.voice;
    const armBeatbox = async () => {
      if (!v) return null;
      const handle = await this.ensureWorklet(v);
      if (!this.beatboxReadyActive) {
        this.beatboxReadyActive = true;
        handle.postMessage({ type: "closeMic", on: true });
        handle.postMessage({
          type: "mouth",
          values: { ...(beatReady(v.body) as Record<string, number>) },
        });
      }
      return handle;
    };

    if (midi < HUM_FROM) {
      if (!on) return null;
      const id = drumPad(midi);
      if (!id) return null;
      if (v) {
        void armBeatbox()
          .then((handle) => handle?.postMessage({ type: "beatHit", id, accent, length: BEAT_HIT_LEN }))
          .catch(() => undefined);
      }
      return id;
    }

    const pitch = midi - HUM_DOWN;
    const prevTop = this.beatHums[this.beatHums.length - 1]?.midi;
    this.beatHums = this.beatHums.filter((h) => h.midi !== midi);
    if (on) {
      this.beatHums.push({ midi, pitch, accent });
      if (v) {
        void armBeatbox()
          .then((handle) => {
            if (!handle) return;
            handle.postMessage({ type: "release", tag: HUM_TAG });
            handle.postMessage({ type: "beatHit", id: "m", note: pitch, accent, length: HUM_LEN, tag: HUM_TAG });
          })
          .catch(() => undefined);
      }
      return "m";
    }

    const nowTop = this.beatHums[this.beatHums.length - 1];
    if (nowTop && nowTop.midi !== prevTop) {
      if (v) {
        void armBeatbox()
          .then((handle) => {
            if (!handle) return;
            handle.postMessage({ type: "release", tag: HUM_TAG });
            handle.postMessage({
              type: "beatHit",
              id: "m",
              note: nowTop.pitch,
              accent: nowTop.accent,
              length: HUM_LEN,
              tag: HUM_TAG,
            });
          })
          .catch(() => undefined);
      }
    } else if (!nowTop && prevTop !== undefined) {
      this.post({ type: "release", tag: HUM_TAG });
    }
    return "m";
  }
}

const liveSinger = new LiveMoppetCoordinator();

export function syncLiveVoiceVolume(): void {
  liveSinger.updateVolume();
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
    const n = Math.max(1, get().syllables.length);
    const clamped = Math.max(0, Math.min(n - 1, i));
    set({ next: clamped });
    liveSinger.post({ type: "cursor", index: clamped });
  },
  setEditIndex: (editIndex) => set({ editIndex: Math.max(0, editIndex) }),
  setMpe: (mpe) => {
    set({ mpe });
    liveSinger.post({ type: "mpe", on: mpe });
  },
  setMode: async (mode) => {
    liveSinger.stopAll();
    set({
      mode,
      last:
        mode === "puppet"
          ? "Perform: hold a key to voice your live mouth posture"
          : mode === "words"
            ? "CHIMERA Sing: each key sings the next syllable (overlap keys for legato)"
            : mode === "edit"
              ? "Step-edit: press a MIDI key to set the highlighted score note"
              : "",
    });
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

/** Populate mouth articulator ranges & neutral posture once `initChimera()` has loaded (`src/app/wire.ts`). */
export function syncLiveEngineSpecs(): void {
  const specs = articSpecs();
  const neutral = neutralArtic();
  KNOBS.forEach(([k, label], i) => {
    MOUTH[i] = [k, specs[k].min, specs[k].max, label];
  });
  liveStore.setState({
    mouth: Object.fromEntries(KNOBS.map(([k]) => [k, neutral[k]])),
  });
}

export function setLiveVoice(v: MoppetVoice): void {
  if (liveSinger.voice && liveSinger.voice.id !== v.id) liveSinger.stopAll();
  liveSinger.voice = v;
  liveSinger.updateVolume();
  liveSinger.post({
    type: "voice",
    body: v.body,
    size: v.size ?? 1,
    vibrato: v.vibrato,
    artic: { ...v.artic },
    source: { ...singingSource(v.source) },
  });
}

export function resetLiveWorklet(): void {
  liveSinger.disposeWorklet();
}

export function setLiveWords(piece: Piece, id: string): void {
  liveSinger.wordsOf = { piece, id };
  const lang = piece.lang ?? "en";
  const t = piece.tracks.find((x) => x.id === id && x.phrases?.length) ?? piece.tracks.find((x) => x.phrases?.length);
  let lines: string[] = t?.phrases ? [...t.phrases] : [];
  if (lines.length === 0) {
    const evTrack =
      piece.tracks.find((x) => x.id === id && x.events.some((ev) => ev.text && ev.text.trim() !== "-")) ??
      piece.tracks.find((x) => x.events.some((ev) => ev.text && ev.text.trim() !== "-"));
    if (evTrack) {
      const joined = evTrack.events
        .map((ev) => ev.text?.trim() ?? "")
        .filter((tok) => tok.length > 0 && tok !== "-" && tok !== "–")
        .join(" ");
      if (joined) lines = [joined];
    }
  }
  const loader = getG2pLoader();
  const needsEnglish = lang === "en" && !loader.englishLoaded();
  const needsMandarin = lines.some(hasHan) && !loader.mandarinLoaded();
  if (needsEnglish || needsMandarin) {
    void loader
      .ensureLyricsLexicons(piece)
      .then(() => {
        if (liveSinger.wordsOf?.piece === piece && liveSinger.wordsOf?.id === id) {
          setLiveWords(piece, id);
        }
      })
      .catch(() => undefined);
  }
  const parsed = lines.flatMap((line) => {
    try {
      return sungSyllables(line, lang);
    } catch {
      return line
        .split(/\s+/)
        .map((w) => w.trim())
        .filter(Boolean)
        .map((w) => ({
          text: w,
          onset: [],
          nucleus: { ipa: "ɑ", stress: 1 },
          coda: [],
          wordEnd: true,
          phraseEnd: false,
        }));
    }
  });
  liveStore.setState({
    syllables: parsed,
    words: parsed.map((s) => (s.melisma ? "–" : s.text)),
    next: 0,
    editIndex: 0,
  });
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
  const target =
    ipa === "m"
      ? { lipAp: 0, jaw: 0.3, velum: 1 }
      : { ...vowelTargets()[bodyName(v)]?.[ipa]?.artic, velum: 0.05 };
  liveStore.setState((s) => ({ mouth: { ...s.mouth, ...target }, last: `Mouth: "${label}"` }));
  liveSinger.post({ type: "mouth", values: target });
}

export function setLivePitchBend(norm: number, channel = 0): void {
  liveSinger.post({ type: "bend", channel, value: norm });
}

export function setLivePressure(norm01: number, channel = 0): void {
  liveSinger.post({ type: "pressure", channel, value: norm01 });
}

export function setLiveKeyPressure(midi: number, norm01: number): void {
  liveSinger.post({ type: "keyPressure", midi, value: norm01 });
}

export function setLiveSlide(norm01: number, channel = 0): void {
  liveSinger.post({ type: "slide", channel, value: norm01 });
}

export async function auditionNote(
  v: MoppetVoice,
  midi: number,
  text = "la",
  durationMs = 380,
  signal?: AbortSignal,
): Promise<void> {
  await liveSinger.audition(v, midi, text || "la", durationMs, signal);
}

export function liveNoteOn(midi: number, velocity = 96, channel = 0): boolean {
  if (!liveSinger.voice || liveStore.getState().mode === "off") return false;
  void liveSinger.triggerNoteOn(midi, velocity, channel);
  return true;
}

export function liveNoteOff(midi: number): boolean {
  return liveSinger.noteOff(midi);
}

export function liveBeatboxKey(midi: number, velocity = 100, on = true): string | null {
  return liveSinger.beatKey(midi, velocity, on);
}

export const liveMidiPitch = () => liveSinger.activePitch;

export function livePose(): Pose | null {
  const pitch = liveSinger.activePitch;
  if (pitch === undefined) return null;
  const p = liveSinger.latestPose;
  if (!p) return SILENT_POSE;
  return poseFromArtic({
    jaw: p.jaw,
    lipAp: p.lipAp,
    lipProt: p.lipProt,
    lipWidth: p.lipWidth,
    labiodental: p.labiodental,
    mouthPressure: p.mouthPressure,
    rms: p.rms,
    voicing: p.voicing,
    pLung: p.pLung,
    f0: p.f0 > 20 ? p.f0 : midiToHz(pitch),
  });
}

const livePressureBuf = new Float32Array(8);
const liveArticBuf = new Float32Array(17);
const liveEmptyBuf = new Float32Array(0);
const liveTeleSnapshot: TelemetryMessage = {
  type: "telemetry",
  t: {
    artic: liveArticBuf,
    phAreas: liveEmptyBuf,
    orAreas: liveEmptyBuf,
    phLen: 0,
    orLen: 0,
    pressureRms: livePressureBuf,
    flow: liveEmptyBuf,
    velumPort: 0,
    glottalArea: liveEmptyBuf,
    glottalFlow: liveEmptyBuf,
    f0: 0,
    voicing: 0,
    pLung: 0,
    outRms: 0,
    noiseLevel: 0,
    noiseNode: 0,
    gate: 0,
    clock: 0,
    active: [],
  },
  load: 0,
  body: { female: 0, child: 0 },
  nPh: 4,
  nOr: 4,
  beatStep: -1,
};

/** Zero-allocation `TelemetryMessage` for the active live-key/MIDI singer so `Expression` responds at rest. */
export function liveTelemetry(): { id: string; tele: TelemetryMessage } | null {
  const pitch = liveSinger.activePitch;
  const v = liveSinger.voice;
  const p = liveSinger.latestPose;
  if (pitch === undefined || !v || !p) return null;
  liveArticBuf[0] = p.jaw;
  liveArticBuf[7] = p.lipAp;
  liveArticBuf[8] = p.lipProt;
  liveArticBuf[9] = p.lipWidth;
  liveArticBuf[10] = p.labiodental;
  livePressureBuf[5] = Math.max(0, p.mouthPressure) * 980.665;
  const t = liveTeleSnapshot.t;
  t.f0 = p.f0 > 20 ? p.f0 : midiToHz(pitch);
  t.voicing = p.voicing;
  t.pLung = p.pLung;
  t.outRms = p.rms;
  t.gate = 1;
  liveTeleSnapshot.body = v.body;
  return { id: v.id, tele: liveTeleSnapshot };
}
