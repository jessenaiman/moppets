import { editVoice } from "../ensemble.ts";
import { auditionNote, liveNoteOff, liveNoteOn, liveStore, offerStaffMidi } from "../live.ts";
import { createStateBox } from "../stateBox.ts";
import { moppetStore } from "../store.ts";
import { byKey, DEFAULT_MAP, sanitizeSavedMap, type ControlKey } from "./controls.ts";
import {
  BUILTIN_GM_ID,
  ports,
  toast,
  type ControllerState,
  type LaunchkeyKnobMode,
  type LaunchkeyPadMode,
  type MidiOutputRoute,
} from "./types.ts";

const REBUILD_MS = 120;
const pending = new Map<number, Map<ControlKey, number>>();
let timer: ReturnType<typeof setTimeout> | null = null;
let lastRebuild = 0;
const heldAuditions = new Map<number, AbortController>();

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

function handleIncomingMidiNote(n: number, v: number, ch: number): void {
  touchControl("key", n);
  controllerStore.setState((s) => ({ heldMidiKeys: s.heldMidiKeys.includes(n) ? s.heldMidiKeys : [...s.heldMidiKeys, n] }));
  if (offerStaffMidi(n, v)) return;
  const curState = controllerStore.getState();
  if (curState.playTarget === "gm") {
    ports.gmLive?.noteOn(curState.gmPresetId, n, v);
    controllerStore.setState({ last: `GM (${curState.gmPresetId}) · MIDI ${n} vel ${v}` });
    return;
  }
  const m = moppetStore.getState();
  const cur = m.voices[m.selected];
  controllerStore.setState({ last: toast({ kind: "midiNote", name: cur.name, midi: n, velocity: v }) });
  if (liveStore.getState().mode === "off") {
    const ac = new AbortController();
    heldAuditions.set(n, ac);
    void auditionNote(cur, n, "la", 320, ac.signal);
  } else {
    liveNoteOn(n, v, ch);
  }
}

function handleIncomingMidiNoteOff(n: number): void {
  controllerStore.setState((s) => ({ heldMidiKeys: s.heldMidiKeys.filter((k) => k !== n) }));
  if (controllerStore.getState().playTarget === "gm") {
    ports.gmLive?.noteOff(controllerStore.getState().gmPresetId, n);
    return;
  }
  heldAuditions.get(n)?.abort();
  heldAuditions.delete(n);
  liveNoteOff(n);
}

function setMidiStatus(status: ControllerState["midi"]["status"], clearKeys = false): void {
  controllerStore.setState((s) => ({
    midi: { status, inputs: [], outputs: [], selectedOutputId: BUILTIN_GM_ID, outputRoute: s.midi.outputRoute },
    ...(clearKeys ? { heldMidiKeys: [] } : {}),
  }));
}

function setMidiImpl(on: boolean): void {
  if (!on) {
    const prevId = controllerStore.getState().midi.selectedOutputId;
    if (prevId && prevId !== BUILTIN_GM_ID) ports.midi?.allNotesOff(prevId);
    ports.midi?.disconnect();
    setMidiStatus("off", true);
    return;
  }
  if (!ports.midi?.supported()) return setMidiStatus("unsupported");
  setMidiStatus("connecting");
  void ports.startAudio();
  ports.midi.connect({
    noteOn: (n, v) => handleIncomingMidiNote(n, v, 0),
    noteOnWithChannel: handleIncomingMidiNote,
    noteOff: handleIncomingMidiNoteOff,
    inputs: (names) => controllerStore.setState((s) => ({ midi: { ...s.midi, status: "on", inputs: names } })),
    outputs: (outputs) =>
      controllerStore.setState((s) => ({
        midi: {
          ...s.midi,
          outputs,
          selectedOutputId:
            s.midi.selectedOutputId === BUILTIN_GM_ID || outputs.some((o) => o.id === s.midi.selectedOutputId)
              ? s.midi.selectedOutputId
              : BUILTIN_GM_ID,
        },
      })),
  }).catch(() => {
    if (controllerStore.getState().midi.status === "connecting") setMidiStatus("denied");
  });
}

function setMidiOutputImpl(selectedOutputId: string | null): void {
  const prev = controllerStore.getState().midi.selectedOutputId;
  if (prev && prev !== selectedOutputId) {
    if (prev === BUILTIN_GM_ID) ports.gmLive?.allNotesOff();
    else ports.midi?.allNotesOff(prev);
  }
  const label =
    selectedOutputId === BUILTIN_GM_ID
      ? "Built-in GM SoundFont"
      : selectedOutputId
        ? (controllerStore.getState().midi.outputs.find((o) => o.id === selectedOutputId)?.name ?? "MIDI Out")
        : "Off";
  controllerStore.setState((s) => ({ midi: { ...s.midi, selectedOutputId }, last: `MIDI Out → ${label}` }));
}

function setMidiOutputRouteImpl(outputRoute: MidiOutputRoute): void {
  const curId = controllerStore.getState().midi.selectedOutputId;
  if (curId === BUILTIN_GM_ID) ports.gmLive?.allNotesOff();
  else if (curId) ports.midi?.allNotesOff(curId);
  controllerStore.setState((s) => ({ midi: { ...s.midi, outputRoute }, last: `MIDI Out route → ${outputRoute}` }));
}

export const controllerStore = createStateBox<ControllerState>((set, get) => ({
  gesture: null,
  bend: 0,
  mod: 0,
  slide: 0.5,
  knobValues: [0.625, 0.625, 0.625, 0.625, 0.625, 0.625, 0.625, 0.625],
  heldMidiKeys: [],
  knobMode: "mixer",
  setKnobMode: (knobMode) => { ports.controller?.saveKnobMode(knobMode); set({ knobMode, last: toast({ kind: "knobMode", mode: knobMode }) }); },
  padMode: "stage",
  setPadMode: (padMode) => { ports.controller?.savePadMode(padMode); set({ padMode, last: toast({ kind: "padMode", mode: padMode }) }); },
  map: { ...DEFAULT_MAP },
  learning: null,
  last: "",
  touched: null,
  learn: (key) => set({ learning: get().learning === key ? null : key }),
  resetMap: () => { ports.controller?.saveMap(DEFAULT_MAP); set({ map: { ...DEFAULT_MAP }, learning: null, last: toast({ kind: "resetMap" }) }); },
  midi: { status: "off", inputs: [], outputs: [], selectedOutputId: BUILTIN_GM_ID, outputRoute: "band" },
  playTarget: "voice",
  gmPresetId: "epiano",
  setPlayTarget: (playTarget) => { ports.gmLive?.allNotesOff(); set({ playTarget, last: playTarget === "gm" ? "Keys → GM Instrument" : "Keys → CHIMERA Voice" }); },
  setGmPresetId: (gmPresetId) => { ports.gmLive?.allNotesOff(); set({ gmPresetId, last: `GM Instrument → ${gmPresetId}` }); },
  setMidiOutput: setMidiOutputImpl,
  setMidiOutputRoute: setMidiOutputRouteImpl,
  setMidi: setMidiImpl,
}));

export function hydrateController(): void {
  if (!ports.controller) return;
  const rawKnob = ports.controller.loadKnobMode();
  const knobMode: LaunchkeyKnobMode = rawKnob === "mixer" || rawKnob === "synth" || rawKnob === "mouth" ? rawKnob : "mixer";
  const rawPad = ports.controller.loadPadMode();
  const padMode: LaunchkeyPadMode = rawPad === "stage" || rawPad === "beatbox" ? rawPad : "stage";
  controllerStore.setState({ knobMode, padMode, map: sanitizeSavedMap(ports.controller.loadMap()) });
}

export const touchControl = (what: "knob" | "pad" | "key", n: number) =>
  controllerStore.setState({ touched: { what, n, at: performance.now() } });
