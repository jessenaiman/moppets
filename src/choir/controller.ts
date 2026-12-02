/**
 * CHIMERA MIDI & Novation Launchkey Mini MK3 Controller Router:
 *  - Maps Launchkey Mini MK3 Top Row Pads (Drum Ch 10 notes [40..43, 48..51] & Session Ch 1/16 [96..103])
 *    directly to the CURRENT SONG'S onstage singers in stage order (never random offstage voices!)
 *  - Maps Bottom Row Pads (Drum [36..39, 44..47] & Session [112..119]) to Play/Pause, Solo, Mute, Save Mix,
 *    and 4 live stage gestures (Sing, Clap, Jump, Cheer)
 *  - Maps Track < / > (CC 103 / 102) and Scene Up/Down (CC 104 / 105) to cycle onstage singers,
 *    and Play / Record buttons (CC 115 / CC 117) to Play/Pause and Save Mix
 *  - Dual Launchkey Knob Bank (CC 21–28):
 *      • `mixer` (default): Knobs 1–8 directly mix Onstage Singers 1–8 (0%–160%) & auto-select that singer
 *      • `synth`: Knob 1 = Selected Singer Volume (0%–160%), Knobs 2–8 = CHIMERA vocal parameters (MIDI-learnable)
 */
import { create } from "zustand";
import { useAudio } from "../audio/audio.ts";
import {
  connectMidi,
  disconnectMidi,
  midiSupported,
  onMidiControl,
  type MidiControl,
  type MidiStatus,
} from "../ui/midi.ts";
import { MOPPET_STAGE_ACTIONS } from "./cast/moppet.ts";
import { editVoice, inspect, play, setSoloMix, useEnsemble } from "./ensemble.ts";
import {
  auditionNote,
  liveBeatboxKey,
  liveNoteOff,
  liveNoteOn,
  MOUTH,
  moveMouth,
  offerStaffMidi,
  setLiveKeyPressure,
  setLivePitchBend,
  setLivePressure,
  setLiveSlide,
  useLive,
} from "./live.ts";
import { triggerCharacterAction } from "./stageActionBus.ts";
import { stageVoicesForPiece } from "./stageCast.ts";
import { useMoppet } from "./store.ts";
import { studio404Name } from "./studio404.ts";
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

const byKey = new Map(CONTROLS.map((c) => [c[0] as ControlKey, c]));

export interface OnstagePadSlot {
  readonly padIndex: number;
  readonly voiceIndex: number;
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

/**
 * Resolve up to 8 onstage singers for the current piece in left-to-right stage order,
 * mapped cleanly onto Launchkey Mini MK3 Top Row Pads 1–8 and Mixer Knobs 1–8.
 */
export function getOnstagePadSlots(): OnstagePadSlot[] {
  const m = useMoppet.getState();
  const stage = stageVoicesForPiece(m.piece, m.voices, m.studio404);
  const seen = new Set<string>();
  const out: OnstagePadSlot[] = [];

  const pushVoice = (id: string, name: string, color: string) => {
    if (seen.has(id) || out.length >= 8) return;
    const voiceIndex = m.voices.findIndex((v) => v.id === id);
    if (voiceIndex < 0) return;
    seen.add(id);
    out.push({ padIndex: out.length, voiceIndex, id, name, color });
  };

  for (const sv of stage) pushVoice(sv.id, sv.name, sv.color);
  for (const tr of m.piece.tracks) {
    if (out.length >= 8) break;
    const v = m.voices.find((x) => x.id === tr.id);
    if (v) pushVoice(v.id, m.studio404 ? studio404Name(v.id, v.name) : v.name, v.color);
  }
  return out;
}

export function applyControl(key: ControlKey, n: number): void {
  const c = byKey.get(key);
  if (!c) return;
  const group = c[6];
  if (group === "body" || group === "size") return rebuildLater(key, n);
  const m = useMoppet.getState();
  const id = m.voices[m.selected].id;
  if (group === "artic") {
    m.edit((v) => void (v.artic[key as keyof typeof v.artic] = n));
    editVoice(id, { artic: useMoppet.getState().voices[m.selected].artic });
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
  const index = useMoppet.getState().selected;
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
    const m = useMoppet.getState();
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

/** Synth-mode encoder map: CC 1 = Launchkey Mod touch strip; Knob 1 (CC 21) = Singer Vol; Knobs 2–8 (CC 22–28) = CHIMERA vocal tract/source. */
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

/** Launchkey Mini MK3 Drum Mode (Ch 10) physical top & bottom row pad note orders. */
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
const MAP_STORAGE = "moppet-midi-map-v3";
const KNOB_MODE_STORAGE = "moppet-lk-knob-mode-v1";
const PAD_MODE_STORAGE = "moppet-lk-pad-mode-v1";

function loadMap(): Record<number, ControlKey> {
  try {
    const saved = JSON.parse(localStorage.getItem(MAP_STORAGE) ?? "null");
    if (saved && typeof saved === "object" && Object.values(saved).every((k) => byKey.has(k as ControlKey))) {
      return { ...DEFAULT_MAP, ...saved };
    }
  } catch {
    // ignore storage block
  }
  return { ...DEFAULT_MAP };
}

function saveMap(map: Record<number, ControlKey>): void {
  try {
    localStorage.setItem(MAP_STORAGE, JSON.stringify(map));
  } catch {
    // ignore storage block
  }
}

function loadKnobMode(): LaunchkeyKnobMode {
  try {
    const raw = localStorage.getItem(KNOB_MODE_STORAGE);
    if (raw === "mixer" || raw === "synth" || raw === "mouth") return raw;
  } catch {
    // ignore
  }
  return "mixer";
}

function loadPadMode(): LaunchkeyPadMode {
  try {
    const raw = localStorage.getItem(PAD_MODE_STORAGE);
    if (raw === "stage" || raw === "beatbox") return raw;
  } catch {
    // ignore
  }
  return "stage";
}

interface ControllerState {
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
  midi: { status: MidiStatus; inputs: string[] };
  setMidi: (on: boolean) => void;
}

const heldAuditions = new Map<number, AbortController>();
const savedMuteLevels = new Map<string, number>();

export const useController = create<ControllerState>((set, get) => ({
  gesture: null,
  bend: 0,
  mod: 0,
  slide: 0.5,
  heldMidiKeys: [],
  knobMode: loadKnobMode(),
  setKnobMode: (knobMode) => {
    try {
      localStorage.setItem(KNOB_MODE_STORAGE, knobMode);
    } catch {
      /* ignore */
    }
    set({
      knobMode,
      last:
        knobMode === "mixer"
          ? "Launchkey Knobs 1–8 → Onstage Singer Volumes (0–160%)"
          : knobMode === "mouth"
            ? "Launchkey Knobs 1–8 → CHIMERA Jaw, Tongue, Lips & Velum"
            : "Launchkey Knobs 1–8 → Selected Singer Vol + CHIMERA Synth",
    });
  },
  padMode: loadPadMode(),
  setPadMode: (padMode) => {
    try {
      localStorage.setItem(PAD_MODE_STORAGE, padMode);
    } catch {
      /* ignore */
    }
    set({
      padMode,
      last:
        padMode === "beatbox"
          ? "Ch 10 Pads → CHIMERA Beatbox drum_pad (35–59 pads, C4+ hum)"
          : "Ch 10 Pads → Stage Cast & Transport",
    });
  },
  map: loadMap(),
  learning: null,
  last: "",
  touched: null,
  learn: (key) => set({ learning: get().learning === key ? null : key }),
  resetMap: () => {
    saveMap(DEFAULT_MAP);
    set({ map: { ...DEFAULT_MAP }, learning: null, last: "Reset Launchkey CC 21–28 encoders." });
  },
  midi: { status: "off", inputs: [] },
  setMidi: (on) => {
    if (!on) {
      disconnectMidi();
      set({ midi: { status: "off", inputs: [] }, heldMidiKeys: [] });
      return;
    }
    if (!midiSupported()) {
      set({ midi: { status: "unsupported", inputs: [] } });
      return;
    }
    set({ midi: { status: "connecting", inputs: [] } });
    void useAudio.getState().start();
    const onMidiNote = (n: number, v: number, ch = 0) => {
      touchControl("key", n);
      set((s) => ({ heldMidiKeys: s.heldMidiKeys.includes(n) ? s.heldMidiKeys : [...s.heldMidiKeys, n] }));
      if (offerStaffMidi(n, v)) return;
      const m = useMoppet.getState();
      const cur = m.voices[m.selected];
      const label = m.studio404 ? studio404Name(cur.id, cur.name) : cur.name;
      set({ last: `${label} · MIDI ${n} (vel ${v})` });
      if (useLive.getState().mode === "off") {
        const ac = new AbortController();
        heldAuditions.set(n, ac);
        void auditionNote(cur, n, "la", 320, ac.signal);
      } else {
        liveNoteOn(n, v, ch);
      }
    };
    connectMidi({
      noteOn: (n, v) => onMidiNote(n, v, 0),
      noteOnWithChannel: onMidiNote,
      noteOff: (n) => {
        set((s) => ({ heldMidiKeys: s.heldMidiKeys.filter((k) => k !== n) }));
        heldAuditions.get(n)?.abort();
        heldAuditions.delete(n);
        liveNoteOff(n);
      },
      inputs: (names) => set({ midi: { status: "on", inputs: names } }),
    }).catch(() => {
      if (get().midi.status === "connecting") set({ midi: { status: "denied", inputs: [] } });
    });
  },
}));

export const ccFor = (map: Record<number, ControlKey>, key: ControlKey): number | undefined => {
  const cc = Object.keys(map).find((k) => map[Number(k)] === key);
  return cc === undefined ? undefined : Number(cc);
};

export const touchControl = (what: "knob" | "pad" | "key", n: number) =>
  useController.setState({ touched: { what, n, at: performance.now() } });

/** Step previous/next among the current song's onstage singers (for Launchkey Track < / >). */
export function stepOnstageSinger(delta: 1 | -1): void {
  const slots = getOnstagePadSlots();
  if (!slots.length) return;
  const m = useMoppet.getState();
  const curId = m.voices[m.selected]?.id;
  const curSlot = slots.findIndex((s) => s.id === curId);
  const nextSlot = slots[(curSlot + delta + slots.length) % slots.length]!;
  m.select(nextSlot.voiceIndex);
  inspect(nextSlot.id);
  touchControl("pad", nextSlot.padIndex);
  useController.setState({
    last: `Selected ${nextSlot.name} (${Math.round(voiceLevel(nextSlot.id) * 100)}%)`,
  });
}

/**
 * Trigger Launchkey Mini MK3 Pad `i`:
 *  - Pads 0..7 (Top Row): Select Onstage Singer 1–8 (+ audition soft feedback if idle)
 *  - Pads 8..15 (Bottom Row): Play/Pause, Solo, Mute, Save Mix, Sing, Clap, Jump, Cheer
 */
export function triggerPad(i: number): void {
  const m = useMoppet.getState();
  touchControl("pad", i);

  if (i >= 0 && i < 8) {
    const slots = getOnstagePadSlots();
    const slot = slots[i];
    if (slot) {
      m.select(slot.voiceIndex);
      inspect(slot.id);
      const pct = Math.round(voiceLevel(slot.id) * 100);
      useController.setState({ last: `Pad ${i + 1} → ${slot.name} (${pct}%)` });
      return;
    }
    if (m.voices[i]) {
      m.select(i);
      inspect(m.voices[i].id);
      const name = m.studio404 ? studio404Name(m.voices[i].id, m.voices[i].name) : m.voices[i].name;
      useController.setState({ last: `Pad ${i + 1} → ${name}` });
    }
    return;
  }

  const cur = m.voices[m.selected];
  const curName = m.studio404 ? studio404Name(cur.id, cur.name) : cur.name;

  if (i === 8) {
    void play(useAudio.getState().start);
    useController.setState({ last: "Launchkey → Play / Pause" });
    return;
  }
  if (i === 9) {
    const nextSolo = !useEnsemble.getState().soloMix;
    inspect(cur.id);
    setSoloMix(nextSolo);
    useController.setState({ last: nextSolo ? `Solo ON · ${curName}` : "Solo OFF" });
    return;
  }
  if (i === 10) {
    const curLvl = voiceLevel(cur.id);
    if (curLvl <= 0.01) {
      const prev = savedMuteLevels.get(cur.id);
      setVoiceLevel(cur.id, prev && prev > 0.05 ? prev : 1);
      useController.setState({ last: `Unmuted ${curName}` });
    } else {
      savedMuteLevels.set(cur.id, curLvl);
      setVoiceLevel(cur.id, 0);
      useController.setState({ last: `Muted ${curName}` });
    }
    return;
  }
  if (i === 11) {
    const ids = getOnstagePadSlots().map((s) => s.id);
    void saveVoiceMix(ids).then((res) => {
      useController.setState({ last: res.message });
      useEnsemble.setState({ message: res.message });
    });
    return;
  }

  const bottomActions = ["sing", "clap", "jump", "cheer"] as const;
  const action = bottomActions[i - 12];
  if (!action) return;
  triggerCharacterAction(cur.id, action, { voiceId: cur.id });
  if (action === "sing") {
    const tr = m.piece.tracks.find((t) => t.id === cur.id);
    const midi = tr?.events[0]?.midi ?? Math.round((cur.register[0] + cur.register[1]) / 2);
    void useAudio.getState().start();
    void auditionNote(cur, midi, "la", 380);
  }
  useController.setState({
    gesture: { id: cur.id, action, at: performance.now() },
    last: `${curName} · ${action}`,
  });
}

function resolveLaunchkeyPadIndex(channel: number, note: number): number {
  // Drum Mode (Ch 10 / 0-based 9): physical Top Row [40..43, 48..51] & Bottom Row [36..39, 44..47]
  if (channel === 9) {
    const topIdx = (LAUNCHKEY_DRUM_TOP_ROW as readonly number[]).indexOf(note);
    if (topIdx >= 0) return topIdx;
    const botIdx = (LAUNCHKEY_DRUM_BOT_ROW as readonly number[]).indexOf(note);
    if (botIdx >= 0) return 8 + botIdx;
  }
  // Session Mode (DAW Port Ch 1 / Ch 16): Top Row 96..103, Bottom Row 112..119
  if (channel === 0 || channel === 15) {
    if (note >= 96 && note <= 103) return note - 96;
    if (note >= 112 && note <= 119) return 8 + (note - 112);
  }
  return -1;
}

export function handleControl(c: MidiControl): boolean {
  if (c.kind === "cc" && c.number >= 21 && c.number <= 28) touchControl("knob", c.number - 21);
  const ctl = useController.getState();

  if (c.kind === "bend") {
    setLivePitchBend(c.value, c.channel);
    useController.setState({
      bend: c.value,
      last: `Pitch bend Ch ${c.channel + 1}: ${c.value >= 0 ? "+" : ""}${Math.round(c.value * 100)}%`,
    });
    return true;
  }
  if (c.kind === "pressure") {
    setLivePressure(c.value / 127, c.channel);
    useController.setState({ last: `Breath pressure: ${Math.round((c.value / 127) * 100)}%` });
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
      if (c.value > 0) triggerPad(9); // Stop/Solo/Mute round button toggles Solo
      return true;
    }
    if ((c.channel === 9 || c.dawPad !== undefined) && ctl.padMode === "beatbox") {
      const beatNote = c.dawPad !== undefined
        ? (c.dawPad < 8 ? LAUNCHKEY_DRUM_TOP_ROW[c.dawPad]! : LAUNCHKEY_DRUM_BOT_ROW[c.dawPad - 8]!)
        : c.number;
      const sound = liveBeatboxKey(beatNote, c.value, c.value > 0);
      if (sound && c.value > 0) {
        const pIdx = c.dawPad ?? resolveLaunchkeyPadIndex(9, beatNote);
        touchControl("pad", pIdx >= 0 ? pIdx : Math.max(0, beatNote - 36) % 16);
        useController.setState({
          last: sound === "m" ? `Beatbox Hum (${beatNote - 24}) · vel ${c.value}` : `Beatbox [${sound}] · vel ${c.value}`,
        });
      }
      return true;
    }
    const padIdx = c.dawPad !== undefined && c.dawPad < 16 ? c.dawPad : resolveLaunchkeyPadIndex(c.channel, c.number);
    if (padIdx >= 0) {
      if (c.value > 0) triggerPad(padIdx);
      return true;
    }
    return false;
  }
  if (c.kind === "cc") {
    // Launchkey Mini MK3 hardware navigation & transport buttons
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
        void play(useAudio.getState().start);
        useController.setState({ last: "Launchkey ▶ Play / Pause" });
        return true;
      }
      if (c.number === 117) {
        const ids = getOnstagePadSlots().map((s) => s.id);
        void saveVoiceMix(ids).then((res) => {
          useController.setState({ last: res.message });
          useEnsemble.setState({ message: res.message });
        });
        return true;
      }
    }

    // Standard Volume CC 7 → Selected Singer Volume (0%–160%)
    if (!ctl.learning && c.number === 7) {
      const m = useMoppet.getState();
      const singer = m.voices[m.selected];
      const value = (c.value / 127) * MAX_VOICE_LEVEL;
      setVoiceLevel(singer.id, value);
      const name = m.studio404 ? studio404Name(singer.id, singer.name) : singer.name;
      useController.setState({ last: `${name} volume · ${Math.round(value * 100)}%` });
      return true;
    }

    // CC 74 (MPE Slide — active only when MPE Lower Zone is on; CC 1 never slides brightness)
    if (!ctl.learning && c.number === 74 && useLive.getState().mpe) {
      const norm = c.value / 127;
      setLiveSlide(norm, c.channel);
      useController.setState({
        slide: norm,
        last: `Slide CC74 · ${Math.round(norm * 100)}%`,
      });
      return true;
    }

    // Puppet / Mouth knob mode routes CC 21..28 directly to CHIMERA's 8 vocal articulators
    if (!ctl.learning && (useLive.getState().mode === "puppet" || ctl.knobMode === "mouth") && c.number >= 21 && c.number < 21 + MOUTH.length) {
      const [mKey, , , mLabel] = MOUTH[c.number - 21]!;
      moveMouth(mKey, c.value / 127);
      useController.setState({ last: `Knob ${c.number - 20} · ${mLabel} ${Math.round((c.value / 127) * 100)}%` });
      return true;
    }

    if (c.number === 1) {
      useController.setState({ mod: c.value / 127 });
    }

    // MIDI Learn
    if (ctl.learning) {
      const map = { ...ctl.map };
      for (const k of Object.keys(map)) if (map[Number(k)] === ctl.learning) delete map[Number(k)];
      map[c.number] = ctl.learning;
      saveMap(map);
      useController.setState({ map, learning: null, last: `CC ${c.number} → ${byKey.get(ctl.learning)![1]}` });
      return true;
    }

    // Launchkey Mini MK3 8 Rotary Knobs (CC 21–28)
    if (c.number >= 21 && c.number <= 28) {
      const knobIdx = c.number - 21;
      if (ctl.knobMode === "mixer") {
        const slots = getOnstagePadSlots();
        const slot = slots[knobIdx];
        if (slot) {
          const m = useMoppet.getState();
          if (m.selected !== slot.voiceIndex) {
            m.select(slot.voiceIndex);
            inspect(slot.id);
          }
          const value = (c.value / 127) * MAX_VOICE_LEVEL;
          setVoiceLevel(slot.id, value);
          useController.setState({
            last: `Knob ${knobIdx + 1} · ${slot.name} ${Math.round(value * 100)}%`,
          });
          return true;
        }
      } else if (c.number === 21) {
        // Synth mode Knob 1 (CC 21) = Selected Singer Volume (0%–160%)
        const m = useMoppet.getState();
        const singer = m.voices[m.selected];
        const value = (c.value / 127) * MAX_VOICE_LEVEL;
        setVoiceLevel(singer.id, value);
        const name = m.studio404 ? studio404Name(singer.id, singer.name) : singer.name;
        useController.setState({ last: `Knob 1 · ${name} Vol ${Math.round(value * 100)}%` });
        return true;
      }
    }

    const key = ctl.map[c.number];
    if (!key) return false;
    const [, label, min, max, step] = byKey.get(key)!;
    const n = Math.round((min + ((max - min) * c.value) / 127) / step) * step;
    applyControl(key, +n.toFixed(4));
    useController.setState({ last: `${label}: ${+n.toFixed(2)}` });
    return true;
  }
  return false;
}

onMidiControl(handleControl);

export function resetSelectedVocal(): void {
  pending.delete(useMoppet.getState().selected);
  useController.setState({ learning: null, bend: 0 });
  useMoppet.getState().reset();
}

export { MOPPET_STAGE_ACTIONS };
