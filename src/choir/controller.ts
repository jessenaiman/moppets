/**
 * CHIMERA MIDI & Novation Launchkey Mini MK3 Controller Router (`S-9` / `S-10`):
 * Pure domain controller logic with zero UI framework, browser storage, UI toast string formatting,
 * or `src/audio/` imports. Concrete persistence, toast formatting, MIDI device, and audio-start
 * adapters are injected from `src/app/wire.ts`.
 */
import type { MidiControl, MidiDevicePort, MidiOutputInfo, MidiStatus } from "./midiDevicePort.ts";
import { MOPPET_STAGE_ACTIONS } from "./cast/moppet.ts";
import { editVoice, inspect, play, setSoloMix, ensembleStore } from "./ensemble.ts";
import {
  auditionNote,
  liveBeatboxKey,
  liveNoteOff,
  liveNoteOn,
  liveStore,
  MOUTH,
  moveMouth,
  offerStaffMidi,
  setLiveKeyPressure,
  setLivePitchBend,
  setLivePressure,
  setLiveSlide,
} from "./live.ts";
import { createStateBox } from "./stateBox.ts";
import { moppetStore } from "./store.ts";
import { MAX_VOICE_LEVEL, saveVoiceMix, setVoiceLevel, voiceLevel } from "./voiceLevels.ts";

export const CONTROLS = [
  ["size", "Airway size: tiny → giant", 0.6, 1.6, 0.01, "×", "size"],
  ["child", "Body: grown → child", 0, 1, 0.01, "", "body"],
  ["female", "Body shape: male → female", 0, 1, 0.01, "", "body"],
  ["larynx", "Larynx height", -1.6, 1.6, 0.05, "cm", "artic"],
  ["velum", "Nasal opening", 0, 1.4, 0.02, "cm²", "artic"],
  ["root", "Tongue root (back ↔ forward)", -1, 1, 0.05, "", "artic"],
  ["ventricular", "False-fold narrowing", 0, 1, 0.01, "", "artic"],
  ["tension", "Fold tension", 0, 1, 0.01, "", "source"],
  ["brightness", "Brightness", 0, 1, 0.01, "", "source"],
  ["roughness", "Gravel / roughness", 0, 1, 0.01, "", "source"],
  ["breathiness", "Breathiness", 0, 0.8, 0.01, "", "source"],
  ["fry", "Spoken vocal fry", 0, 1, 0.01, "", "source"],
] as const;

export type ControlKey = (typeof CONTROLS)[number][0];
export type ControlGroup = (typeof CONTROLS)[number][6];
export type LaunchkeyKnobMode = "mixer" | "synth" | "mouth";
export type LaunchkeyPadMode = "stage" | "beatbox";
export type MidiOutputRoute = "all" | "vocals" | "band";
export type MidiPlayTarget = "voice" | "gm";

export const BUILTIN_GM_ID = "builtin-gm";

let gmLiveCallbacks: {
  noteOn: (presetId: string, midi: number, velocity: number) => void;
  noteOff: (presetId: string, midi: number) => void;
  allNotesOff: () => void;
} | null = null;

export function configureGmLivePort(cbs: {
  noteOn: (presetId: string, midi: number, velocity: number) => void;
  noteOff: (presetId: string, midi: number) => void;
  allNotesOff: () => void;
}): void {
  gmLiveCallbacks = cbs;
}

const byKey = new Map(CONTROLS.map((c) => [c[0] as ControlKey, c]));

export interface OnstagePadSlot {
  readonly padIndex: number;
  readonly voiceIndex: number;
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

export type ControllerToastEvent =
  | { kind: "knobMode"; mode: LaunchkeyKnobMode }
  | { kind: "padMode"; mode: LaunchkeyPadMode }
  | { kind: "resetMap" }
  | { kind: "midiNote"; name: string; midi: number; velocity: number }
  | { kind: "selectedSinger"; name: string; pct: number }
  | { kind: "padSelect"; padNumber: number; name: string; pct?: number }
  | { kind: "transportPlayPause"; hwButton?: boolean }
  | { kind: "solo"; on: boolean; name: string }
  | { kind: "mute"; muted: boolean; name: string }
  | { kind: "action"; name: string; action: string }
  | { kind: "bend"; channel: number; value: number }
  | { kind: "pressure"; pct: number }
  | { kind: "beatbox"; sound: string; note: number; velocity: number }
  | { kind: "singerVolume"; name: string; pct: number; knobNumber?: number }
  | { kind: "slide"; pct: number }
  | { kind: "mouthKnob"; knobNumber: number; label: string; pct: number }
  | { kind: "learnedCc"; cc: number; label: string }
  | { kind: "paramValue"; label: string; value: number };

export interface ControllerPort {
  loadMap(): Record<string, unknown> | null;
  saveMap(map: Record<number, ControlKey>): void;
  loadKnobMode(): string | null;
  saveKnobMode(mode: LaunchkeyKnobMode): void;
  loadPadMode(): string | null;
  savePadMode(mode: LaunchkeyPadMode): void;
  formatToast(event: ControllerToastEvent): string;
}

let controllerPort: ControllerPort | null = null;
let midiPort: MidiDevicePort | null = null;
let startAudioFn: () => Promise<void> = async () => {};

export function configureController(deps: {
  port: ControllerPort;
  midi: MidiDevicePort;
  startAudio: () => Promise<void>;
}): void {
  controllerPort = deps.port;
  midiPort = deps.midi;
  startAudioFn = deps.startAudio;
}

const toast = (event: ControllerToastEvent): string =>
  controllerPort ? controllerPort.formatToast(event) : "";

export function getOnstagePadSlots(): OnstagePadSlot[] {
  const m = moppetStore.getState();
  const seen = new Set<string>();
  const out: OnstagePadSlot[] = [];

  const pushVoice = (id: string, name: string, color: string) => {
    if (seen.has(id) || out.length >= 8) return;
    const voiceIndex = m.voices.findIndex((v) => v.id === id);
    if (voiceIndex < 0) return;
    seen.add(id);
    out.push({ padIndex: out.length, voiceIndex, id, name, color });
  };

  for (const id of m.piece.stage ?? []) {
    if (out.length >= 8) break;
    const v = m.voices.find((x) => x.id === id);
    if (v) pushVoice(v.id, v.name, v.color);
  }
  for (const tr of m.piece.tracks) {
    if (out.length >= 8) break;
    const v = m.voices.find((x) => x.id === tr.id);
    if (v) pushVoice(v.id, v.name, v.color);
  }
  return out;
}

export function applyControl(key: ControlKey, n: number): void {
  const c = byKey.get(key);
  if (!c) return;
  const group = c[6];
  if (group === "body" || group === "size") return rebuildLater(key, n);
  const m = moppetStore.getState();
  const id = m.voices[m.selected].id;
  if (group === "artic") {
    m.edit((v) => void (v.artic[key as keyof typeof v.artic] = n));
    editVoice(id, { artic: moppetStore.getState().voices[m.selected].artic });
  } else {
    m.edit((v) => void ((v.source as unknown as Record<string, number>)[key] = n));
    editVoice(id, { source: { [key]: n } });
  }
}

const REBUILD_MS = 120;
const pending = new Map<number, Map<ControlKey, number>>();
let timer: ReturnType<typeof setTimeout> | null = null;
let lastRebuild = 0;

function rebuildLater(key: ControlKey, n: number): void {
  const index = moppetStore.getState().selected;
  const values = pending.get(index) ?? new Map<ControlKey, number>();
  values.set(key, n);
  pending.set(index, values);
  if (timer) return;
  const wait = Math.max(0, lastRebuild + REBUILD_MS - performance.now());
  timer = setTimeout(() => {
    timer = null;
    lastRebuild = performance.now();
    const changes = [...pending];
    pending.clear();
    const m = moppetStore.getState();
    for (const [idx, vals] of changes) {
      m.edit((v) => {
        for (const [k, x] of vals) {
          if (k === "size") v.size = x;
          else v.body = { ...v.body, [k]: x };
        }
      }, idx);
      editVoice(m.voices[idx].id, { rerender: true });
    }
  }, wait);
}

export const DEFAULT_MAP: Record<number, ControlKey> = {
  1: "tension",
  22: "brightness",
  23: "tension",
  24: "breathiness",
  25: "roughness",
  26: "larynx",
  27: "size",
  28: "ventricular",
};

const LAUNCHKEY_DRUM_TOP_ROW = [40, 41, 42, 43, 48, 49, 50, 51] as const;
const LAUNCHKEY_DRUM_BOT_ROW = [36, 37, 38, 39, 44, 45, 46, 47] as const;

export const BOTTOM_PAD_LABELS = [
  "Play / Pause",
  "Solo",
  "Mute",
  "Save Mix",
  "Sing",
  "Clap",
  "Jump",
  "Cheer",
] as const;

export const ACTIONS = ["idle", "sing", "walk", "jump", "spin", "bow", "nod", "cheer"] as const;

function sanitizeSavedMap(saved: Record<string, unknown> | null): Record<number, ControlKey> {
  if (saved && typeof saved === "object" && Object.values(saved).every((k) => byKey.has(k as ControlKey))) {
    const out: Record<number, ControlKey> = { ...DEFAULT_MAP };
    for (const [cc, k] of Object.entries(saved)) out[Number(cc)] = k as ControlKey;
    return out;
  }
  return { ...DEFAULT_MAP };
}

export interface ControllerState {
  gesture: { id: string; action: string; at: number } | null;
  bend: number;
  mod: number;
  slide: number;
  heldMidiKeys: number[];
  knobMode: LaunchkeyKnobMode;
  setKnobMode: (mode: LaunchkeyKnobMode) => void;
  padMode: LaunchkeyPadMode;
  setPadMode: (mode: LaunchkeyPadMode) => void;
  map: Record<number, ControlKey>;
  learning: ControlKey | null;
  last: string;
  touched: { what: "knob" | "pad" | "key"; n: number; at: number } | null;
  learn: (key: ControlKey | null) => void;
  resetMap: () => void;
  midi: {
    status: MidiStatus;
    inputs: string[];
    outputs: MidiOutputInfo[];
    selectedOutputId: string | null;
    outputRoute: MidiOutputRoute;
  };
  playTarget: MidiPlayTarget;
  gmPresetId: string;
  setPlayTarget: (target: MidiPlayTarget) => void;
  setGmPresetId: (presetId: string) => void;
  setMidi: (on: boolean) => void;
  setMidiOutput: (id: string | null) => void;
  setMidiOutputRoute: (route: MidiOutputRoute) => void;
}

const heldAuditions = new Map<number, AbortController>();
const savedMuteLevels = new Map<string, number>();

export const controllerStore = createStateBox<ControllerState>((set, get) => ({
  gesture: null,
  bend: 0,
  mod: 0,
  slide: 0.5,
  heldMidiKeys: [],
  knobMode: "mixer",
  setKnobMode: (knobMode) => {
    controllerPort?.saveKnobMode(knobMode);
    set({ knobMode, last: toast({ kind: "knobMode", mode: knobMode }) });
  },
  padMode: "stage",
  setPadMode: (padMode) => {
    controllerPort?.savePadMode(padMode);
    set({ padMode, last: toast({ kind: "padMode", mode: padMode }) });
  },
  map: { ...DEFAULT_MAP },
  learning: null,
  last: "",
  touched: null,
  learn: (key) => set({ learning: get().learning === key ? null : key }),
  resetMap: () => {
    controllerPort?.saveMap(DEFAULT_MAP);
    set({ map: { ...DEFAULT_MAP }, learning: null, last: toast({ kind: "resetMap" }) });
  },
  midi: {
    status: "off",
    inputs: [],
    outputs: [],
    selectedOutputId: BUILTIN_GM_ID,
    outputRoute: "band",
  },
  playTarget: "voice",
  gmPresetId: "epiano",
  setPlayTarget: (playTarget) => {
    gmLiveCallbacks?.allNotesOff();
    set({ playTarget, last: playTarget === "gm" ? "Keys → GM Instrument" : "Keys → CHIMERA Voice" });
  },
  setGmPresetId: (gmPresetId) => {
    gmLiveCallbacks?.allNotesOff();
    set({ gmPresetId, last: `GM Instrument → ${gmPresetId}` });
  },
  setMidiOutput: (selectedOutputId) => {
    const prev = get().midi.selectedOutputId;
    if (prev && prev !== selectedOutputId) {
      if (prev === BUILTIN_GM_ID) gmLiveCallbacks?.allNotesOff();
      else midiPort?.allNotesOff(prev);
    }
    const label =
      selectedOutputId === BUILTIN_GM_ID
        ? "Built-in GM SoundFont"
        : selectedOutputId
          ? (get().midi.outputs.find((o) => o.id === selectedOutputId)?.name ?? "MIDI Out")
          : "Off";
    set((s) => ({
      midi: { ...s.midi, selectedOutputId },
      last: `MIDI Out → ${label}`,
    }));
  },
  setMidiOutputRoute: (outputRoute) => {
    const curId = get().midi.selectedOutputId;
    if (curId === BUILTIN_GM_ID) gmLiveCallbacks?.allNotesOff();
    else if (curId) midiPort?.allNotesOff(curId);
    set((s) => ({
      midi: { ...s.midi, outputRoute },
      last: `MIDI Out route → ${outputRoute}`,
    }));
  },
  setMidi: (on) => {
    if (!on) {
      const prevId = get().midi.selectedOutputId;
      if (prevId && prevId !== BUILTIN_GM_ID) midiPort?.allNotesOff(prevId);
      midiPort?.disconnect();
      set((s) => ({
        midi: {
          status: "off",
          inputs: [],
          outputs: [],
          selectedOutputId: s.midi.selectedOutputId === BUILTIN_GM_ID ? BUILTIN_GM_ID : BUILTIN_GM_ID,
          outputRoute: s.midi.outputRoute,
        },
        heldMidiKeys: [],
      }));
      return;
    }
    if (!midiPort?.supported()) {
      set((s) => ({
        midi: {
          status: "unsupported",
          inputs: [],
          outputs: [],
          selectedOutputId: s.midi.selectedOutputId === BUILTIN_GM_ID ? BUILTIN_GM_ID : BUILTIN_GM_ID,
          outputRoute: s.midi.outputRoute,
        },
      }));
      return;
    }
    set((s) => ({
      midi: {
        status: "connecting",
        inputs: [],
        outputs: [],
        selectedOutputId: s.midi.selectedOutputId ?? BUILTIN_GM_ID,
        outputRoute: s.midi.outputRoute,
      },
    }));
    void startAudioFn();
    const onMidiNote = (n: number, v: number, ch = 0) => {
      touchControl("key", n);
      set((s) => ({ heldMidiKeys: s.heldMidiKeys.includes(n) ? s.heldMidiKeys : [...s.heldMidiKeys, n] }));
      if (offerStaffMidi(n, v)) return;
      const curState = get();
      if (curState.playTarget === "gm") {
        gmLiveCallbacks?.noteOn(curState.gmPresetId, n, v);
        set({ last: `GM (${curState.gmPresetId}) · MIDI ${n} vel ${v}` });
        return;
      }
      const m = moppetStore.getState();
      const cur = m.voices[m.selected];
      const label = cur.name;
      set({ last: toast({ kind: "midiNote", name: label, midi: n, velocity: v }) });
      if (liveStore.getState().mode === "off") {
        const ac = new AbortController();
        heldAuditions.set(n, ac);
        void auditionNote(cur, n, "la", 320, ac.signal);
      } else {
        liveNoteOn(n, v, ch);
      }
    };
    midiPort.connect({
      noteOn: (n, v) => onMidiNote(n, v, 0),
      noteOnWithChannel: onMidiNote,
      noteOff: (n) => {
        set((s) => ({ heldMidiKeys: s.heldMidiKeys.filter((k) => k !== n) }));
        if (get().playTarget === "gm") {
          gmLiveCallbacks?.noteOff(get().gmPresetId, n);
          return;
        }
        heldAuditions.get(n)?.abort();
        heldAuditions.delete(n);
        liveNoteOff(n);
      },
      inputs: (names) => set((s) => ({ midi: { ...s.midi, status: "on", inputs: names } })),
      outputs: (outputs) =>
        set((s) => ({
          midi: {
            ...s.midi,
            outputs,
            selectedOutputId:
              s.midi.selectedOutputId === BUILTIN_GM_ID ||
              outputs.some((o) => o.id === s.midi.selectedOutputId)
                ? s.midi.selectedOutputId
                : BUILTIN_GM_ID,
          },
        })),
    }).catch(() => {
      if (get().midi.status === "connecting") {
        set((s) => ({
          midi: {
            status: "denied",
            inputs: [],
            outputs: [],
            selectedOutputId: s.midi.selectedOutputId === BUILTIN_GM_ID ? BUILTIN_GM_ID : BUILTIN_GM_ID,
            outputRoute: s.midi.outputRoute,
          },
        }));
      }
    });
  },
}));

export function hydrateController(): void {
  if (!controllerPort) return;
  const rawKnob = controllerPort.loadKnobMode();
  const knobMode: LaunchkeyKnobMode =
    rawKnob === "mixer" || rawKnob === "synth" || rawKnob === "mouth" ? rawKnob : "mixer";
  const rawPad = controllerPort.loadPadMode();
  const padMode: LaunchkeyPadMode = rawPad === "stage" || rawPad === "beatbox" ? rawPad : "stage";
  const map = sanitizeSavedMap(controllerPort.loadMap());
  controllerStore.setState({ knobMode, padMode, map });
}

export const ccFor = (map: Record<number, ControlKey>, key: ControlKey): number | undefined => {
  const cc = Object.keys(map).find((k) => map[Number(k)] === key);
  return cc === undefined ? undefined : Number(cc);
};

export const touchControl = (what: "knob" | "pad" | "key", n: number) =>
  controllerStore.setState({ touched: { what, n, at: performance.now() } });

export function stepOnstageSinger(delta: 1 | -1): void {
  const slots = getOnstagePadSlots();
  if (!slots.length) return;
  const m = moppetStore.getState();
  const curId = m.voices[m.selected]?.id;
  const curSlot = slots.findIndex((s) => s.id === curId);
  const nextSlot = slots[(curSlot + delta + slots.length) % slots.length]!;
  m.select(nextSlot.voiceIndex);
  inspect(nextSlot.id);
  touchControl("pad", nextSlot.padIndex);
  controllerStore.setState({
    last: toast({ kind: "selectedSinger", name: nextSlot.name, pct: Math.round(voiceLevel(nextSlot.id) * 100) }),
  });
}

export function triggerPad(i: number): void {
  const m = moppetStore.getState();
  touchControl("pad", i);

  if (i >= 0 && i < 8) {
    const slots = getOnstagePadSlots();
    const slot = slots[i];
    if (slot) {
      m.select(slot.voiceIndex);
      inspect(slot.id);
      const pct = Math.round(voiceLevel(slot.id) * 100);
      controllerStore.setState({ last: toast({ kind: "padSelect", padNumber: i + 1, name: slot.name, pct }) });
      return;
    }
    if (m.voices[i]) {
      m.select(i);
      inspect(m.voices[i].id);
      const name = m.voices[i].name;
      controllerStore.setState({ last: toast({ kind: "padSelect", padNumber: i + 1, name }) });
    }
    return;
  }

  const cur = m.voices[m.selected];
  const curName = cur.name;

  if (i === 8) {
    void play(startAudioFn);
    controllerStore.setState({ last: toast({ kind: "transportPlayPause" }) });
    return;
  }
  if (i === 9) {
    const nextSolo = !ensembleStore.getState().soloMix;
    inspect(cur.id);
    setSoloMix(nextSolo);
    controllerStore.setState({ last: toast({ kind: "solo", on: nextSolo, name: curName }) });
    return;
  }
  if (i === 10) {
    const curLvl = voiceLevel(cur.id);
    if (curLvl <= 0.01) {
      const prev = savedMuteLevels.get(cur.id);
      setVoiceLevel(cur.id, prev && prev > 0.05 ? prev : 1);
      controllerStore.setState({ last: toast({ kind: "mute", muted: false, name: curName }) });
    } else {
      savedMuteLevels.set(cur.id, curLvl);
      setVoiceLevel(cur.id, 0);
      controllerStore.setState({ last: toast({ kind: "mute", muted: true, name: curName }) });
    }
    return;
  }
  if (i === 11) {
    const ids = getOnstagePadSlots().map((s) => s.id);
    void saveVoiceMix(ids).then((res) => {
      controllerStore.setState({ last: res.message });
      ensembleStore.setState({ message: res.message });
    });
    return;
  }

  const bottomActions = ["sing", "clap", "jump", "cheer"] as const;
  const action = bottomActions[i - 12];
  if (!action) return;
  if (action === "sing") {
    const tr = m.piece.tracks.find((t) => t.id === cur.id);
    const midi = tr?.events[0]?.midi ?? Math.round((cur.register[0] + cur.register[1]) / 2);
    void startAudioFn();
    void auditionNote(cur, midi, "la", 380);
  }
  controllerStore.setState({
    gesture: { id: cur.id, action, at: performance.now() },
    last: toast({ kind: "action", name: curName, action }),
  });
}

function resolveLaunchkeyPadIndex(channel: number, note: number): number {
  if (channel === 9) {
    const topIdx = (LAUNCHKEY_DRUM_TOP_ROW as readonly number[]).indexOf(note);
    if (topIdx >= 0) return topIdx;
    const botIdx = (LAUNCHKEY_DRUM_BOT_ROW as readonly number[]).indexOf(note);
    if (botIdx >= 0) return 8 + botIdx;
  }
  if (channel === 0 || channel === 15) {
    if (note >= 96 && note <= 103) return note - 96;
    if (note >= 112 && note <= 119) return 8 + (note - 112);
  }
  return -1;
}

export function handleControl(c: MidiControl): boolean {
  if (c.kind === "cc" && c.number >= 21 && c.number <= 28) touchControl("knob", c.number - 21);
  const ctl = controllerStore.getState();

  if (c.kind === "bend") {
    setLivePitchBend(c.value, c.channel);
    controllerStore.setState({
      bend: c.value,
      last: toast({ kind: "bend", channel: c.channel + 1, value: c.value }),
    });
    return true;
  }
  if (c.kind === "pressure") {
    setLivePressure(c.value / 127, c.channel);
    controllerStore.setState({ last: toast({ kind: "pressure", pct: Math.round((c.value / 127) * 100) }) });
    return true;
  }
  if (c.kind === "keyPressure") {
    setLiveKeyPressure(c.number, c.value / 127);
    return true;
  }
  if (c.kind === "note") {
    if (c.dawPad === 104) {
      if (c.value > 0) stepOnstageSinger(1);
      return true;
    }
    if (c.dawPad === 105) {
      if (c.value > 0) triggerPad(9);
      return true;
    }
    if ((c.channel === 9 || c.dawPad !== undefined) && ctl.padMode === "beatbox") {
      const beatNote =
        c.dawPad !== undefined
          ? c.dawPad < 8
            ? LAUNCHKEY_DRUM_TOP_ROW[c.dawPad]!
            : LAUNCHKEY_DRUM_BOT_ROW[c.dawPad - 8]!
          : c.number;
      const sound = liveBeatboxKey(beatNote, c.value, c.value > 0);
      if (sound && c.value > 0) {
        const pIdx = c.dawPad ?? resolveLaunchkeyPadIndex(9, beatNote);
        touchControl("pad", pIdx >= 0 ? pIdx : Math.max(0, beatNote - 36) % 16);
        controllerStore.setState({
          last: toast({ kind: "beatbox", sound, note: beatNote, velocity: c.value }),
        });
      }
      return true;
    }
    const padIdx =
      c.dawPad !== undefined && c.dawPad < 16 ? c.dawPad : resolveLaunchkeyPadIndex(c.channel, c.number);
    if (padIdx >= 0) {
      if (c.value > 0) triggerPad(padIdx);
      return true;
    }
    return false;
  }
  if (c.kind === "cc") {
    if (!ctl.learning && c.value > 0) {
      if (c.number === 102 || c.number === 105) {
        stepOnstageSinger(1);
        return true;
      }
      if (c.number === 103 || c.number === 104) {
        stepOnstageSinger(-1);
        return true;
      }
      if (c.number === 115) {
        void play(startAudioFn);
        controllerStore.setState({ last: toast({ kind: "transportPlayPause", hwButton: true }) });
        return true;
      }
      if (c.number === 117) {
        const ids = getOnstagePadSlots().map((s) => s.id);
        void saveVoiceMix(ids).then((res) => {
          controllerStore.setState({ last: res.message });
          ensembleStore.setState({ message: res.message });
        });
        return true;
      }
    }

    if (!ctl.learning && c.number === 7) {
      const m = moppetStore.getState();
      const singer = m.voices[m.selected];
      const value = (c.value / 127) * MAX_VOICE_LEVEL;
      setVoiceLevel(singer.id, value);
      const name = singer.name;
      controllerStore.setState({
        last: toast({ kind: "singerVolume", name, pct: Math.round(value * 100) }),
      });
      return true;
    }

    if (!ctl.learning && c.number === 74 && liveStore.getState().mpe) {
      const norm = c.value / 127;
      setLiveSlide(norm, c.channel);
      controllerStore.setState({
        slide: norm,
        last: toast({ kind: "slide", pct: Math.round(norm * 100) }),
      });
      return true;
    }

    if (
      !ctl.learning &&
      (liveStore.getState().mode === "puppet" || ctl.knobMode === "mouth") &&
      c.number >= 21 &&
      c.number < 21 + MOUTH.length
    ) {
      const [mKey, , , mLabel] = MOUTH[c.number - 21]!;
      moveMouth(mKey, c.value / 127);
      controllerStore.setState({
        last: toast({
          kind: "mouthKnob",
          knobNumber: c.number - 20,
          label: mLabel,
          pct: Math.round((c.value / 127) * 100),
        }),
      });
      return true;
    }

    if (c.number === 1) {
      controllerStore.setState({ mod: c.value / 127 });
    }

    if (ctl.learning) {
      const map = { ...ctl.map };
      for (const k of Object.keys(map)) if (map[Number(k)] === ctl.learning) delete map[Number(k)];
      map[c.number] = ctl.learning;
      controllerPort?.saveMap(map);
      controllerStore.setState({
        map,
        learning: null,
        last: toast({ kind: "learnedCc", cc: c.number, label: byKey.get(ctl.learning)![1] }),
      });
      return true;
    }

    if (c.number >= 21 && c.number <= 28) {
      const knobIdx = c.number - 21;
      if (ctl.knobMode === "mixer") {
        const slots = getOnstagePadSlots();
        const slot = slots[knobIdx];
        if (slot) {
          const m = moppetStore.getState();
          if (m.selected !== slot.voiceIndex) {
            m.select(slot.voiceIndex);
            inspect(slot.id);
          }
          const value = (c.value / 127) * MAX_VOICE_LEVEL;
          setVoiceLevel(slot.id, value);
          controllerStore.setState({
            last: toast({
              kind: "singerVolume",
              name: slot.name,
              pct: Math.round(value * 100),
              knobNumber: knobIdx + 1,
            }),
          });
          return true;
        }
      } else if (c.number === 21) {
        const m = moppetStore.getState();
        const singer = m.voices[m.selected];
        const value = (c.value / 127) * MAX_VOICE_LEVEL;
        setVoiceLevel(singer.id, value);
        const name = singer.name;
        controllerStore.setState({
          last: toast({ kind: "singerVolume", name, pct: Math.round(value * 100), knobNumber: 1 }),
        });
        return true;
      }
    }

    const key = ctl.map[c.number];
    if (!key) return false;
    const [, label, min, max, step] = byKey.get(key)!;
    const n = Math.round((min + ((max - min) * c.value) / 127) / step) * step;
    applyControl(key, +n.toFixed(4));
    controllerStore.setState({ last: toast({ kind: "paramValue", label, value: +n.toFixed(2) }) });
    return true;
  }
  return false;
}

export function resetSelectedVocal(): void {
  pending.delete(moppetStore.getState().selected);
  controllerStore.setState({ learning: null, bend: 0 });
  moppetStore.getState().reset();
}

export { MOPPET_STAGE_ACTIONS };
