import { ensembleStore, inspect, play } from "../ensemble.ts";
import { liveBeatboxKey, liveStore, MOUTH, moveMouth, setLiveKeyPressure, setLivePitchBend, setLivePressure, setLiveSlide } from "../live.ts";
import type { MidiControl } from "../midiDevicePort.ts";
import { moppetStore } from "../store.ts";
import { MAX_VOICE_LEVEL, saveVoiceMix, setVoiceLevel } from "../voiceLevels.ts";
import { byKey, getOnstagePadSlots, LAUNCHKEY_DRUM_BOT_ROW, LAUNCHKEY_DRUM_TOP_ROW, resolveLaunchkeyPadIndex } from "./controls.ts";
import { stepOnstageSinger, triggerPad } from "./pads.ts";
import { applyControl, controllerStore, touchControl } from "./store.ts";
import { ports, toast, type ControllerState } from "./types.ts";

function handleNoteControl(c: MidiControl, ctl: ControllerState): boolean {
  if (c.dawPad === 104) { if (c.value > 0) stepOnstageSinger(1); return true; }
  if (c.dawPad === 105) { if (c.value > 0) triggerPad(9); return true; }
  if ((c.channel === 9 || c.dawPad !== undefined) && ctl.padMode === "beatbox") {
    const beatNote = c.dawPad !== undefined
      ? (c.dawPad < 8 ? LAUNCHKEY_DRUM_TOP_ROW[c.dawPad]! : LAUNCHKEY_DRUM_BOT_ROW[c.dawPad - 8]!)
      : c.number;
    const sound = liveBeatboxKey(beatNote, c.value, c.value > 0);
    if (sound && c.value > 0) {
      const pIdx = c.dawPad ?? resolveLaunchkeyPadIndex(9, beatNote);
      touchControl("pad", pIdx >= 0 ? pIdx : Math.max(0, beatNote - 36) % 16);
      controllerStore.setState({ last: toast({ kind: "beatbox", sound, note: beatNote, velocity: c.value }) });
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

function handleTransportCc(c: MidiControl): boolean {
  if (c.value <= 0) return false;
  if (c.number === 102 || c.number === 105) { stepOnstageSinger(1); return true; }
  if (c.number === 103 || c.number === 104) { stepOnstageSinger(-1); return true; }
  if (c.number === 115) {
    void play(ports.startAudio);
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
  return false;
}

function handleExpressionCc(c: MidiControl, ctl: ControllerState): boolean {
  if (c.number === 7) {
    const m = moppetStore.getState();
    const singer = m.voices[m.selected];
    const value = (c.value / 127) * MAX_VOICE_LEVEL;
    setVoiceLevel(singer.id, value);
    controllerStore.setState({ last: toast({ kind: "singerVolume", name: singer.name, pct: Math.round(value * 100) }) });
    return true;
  }
  if (c.number === 74 && liveStore.getState().mpe) {
    const norm = c.value / 127;
    setLiveSlide(norm, c.channel);
    controllerStore.setState({ slide: norm, last: toast({ kind: "slide", pct: Math.round(norm * 100) }) });
    return true;
  }
  if ((liveStore.getState().mode === "puppet" || ctl.knobMode === "mouth") && c.number >= 21 && c.number < 21 + MOUTH.length) {
    const [mKey, , , mLabel] = MOUTH[c.number - 21]!;
    moveMouth(mKey, c.value / 127);
    controllerStore.setState({ last: toast({ kind: "mouthKnob", knobNumber: c.number - 20, label: mLabel, pct: Math.round((c.value / 127) * 100) }) });
    return true;
  }
  return false;
}

function handleMixerKnobCc(c: MidiControl, ctl: ControllerState): boolean {
  if (c.number < 21 || c.number > 28) return false;
  const knobIdx = c.number - 21;
  if (ctl.knobMode === "mixer") {
    const slot = getOnstagePadSlots()[knobIdx];
    if (!slot) return false;
    const m = moppetStore.getState();
    if (m.selected !== slot.voiceIndex) { m.select(slot.voiceIndex); inspect(slot.id); }
    const value = (c.value / 127) * MAX_VOICE_LEVEL;
    setVoiceLevel(slot.id, value);
    controllerStore.setState({ last: toast({ kind: "singerVolume", name: slot.name, pct: Math.round(value * 100), knobNumber: knobIdx + 1 }) });
    return true;
  }
  if (c.number !== 21) return false;
  const m = moppetStore.getState();
  const singer = m.voices[m.selected];
  const value = (c.value / 127) * MAX_VOICE_LEVEL;
  setVoiceLevel(singer.id, value);
  controllerStore.setState({ last: toast({ kind: "singerVolume", name: singer.name, pct: Math.round(value * 100), knobNumber: 1 }) });
  return true;
}

function handleCcControl(c: MidiControl, ctl: ControllerState): boolean {
  if (!ctl.learning && (handleTransportCc(c) || handleExpressionCc(c, ctl))) return true;
  if (c.number === 1) controllerStore.setState({ mod: c.value / 127 });
  if (ctl.learning) {
    const map = { ...ctl.map };
    for (const k of Object.keys(map)) if (map[Number(k)] === ctl.learning) delete map[Number(k)];
    map[c.number] = ctl.learning;
    ports.controller?.saveMap(map);
    controllerStore.setState({ map, learning: null, last: toast({ kind: "learnedCc", cc: c.number, label: byKey.get(ctl.learning)![1] }) });
    return true;
  }
  if (handleMixerKnobCc(c, ctl)) return true;
  const key = ctl.map[c.number];
  if (!key) return false;
  const [, label, min, max, step] = byKey.get(key)!;
  const n = Math.round((min + ((max - min) * c.value) / 127) / step) * step;
  applyControl(key, +n.toFixed(4));
  controllerStore.setState({ last: toast({ kind: "paramValue", label, value: +n.toFixed(2) }) });
  return true;
}

export function handleControl(c: MidiControl): boolean {
  if (c.kind === "cc" && c.number >= 21 && c.number <= 28) {
    const idx = c.number - 21;
    const norm = Math.max(0, Math.min(1, c.value / 127));
    controllerStore.setState((s) => {
      const next = s.knobValues.slice();
      next[idx] = norm;
      return { knobValues: next, touched: { what: "knob", n: idx, at: performance.now() } };
    });
  }
  const ctl = controllerStore.getState();
  if (c.kind === "bend") {
    setLivePitchBend(c.value, c.channel);
    controllerStore.setState({ bend: c.value, last: toast({ kind: "bend", channel: c.channel + 1, value: c.value }) });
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
  if (c.kind === "note") return handleNoteControl(c, ctl);
  if (c.kind === "cc") return handleCcControl(c, ctl);
  return false;
}
