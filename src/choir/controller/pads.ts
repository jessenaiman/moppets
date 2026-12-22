import { ensembleStore, inspect, play, setSoloMix } from "../ensemble.ts";
import { auditionNote } from "../live.ts";
import { moppetStore } from "../store.ts";
import { saveVoiceMix, setVoiceLevel, voiceLevel } from "../voiceLevels.ts";
import { getOnstagePadSlots } from "./controls.ts";
import { controllerStore, touchControl } from "./store.ts";
import { ports, toast } from "./types.ts";

const savedMuteLevels = new Map<string, number>();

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

function triggerSlotPad(i: number): void {
  const m = moppetStore.getState();
  const slot = getOnstagePadSlots()[i];
  if (slot) {
    m.select(slot.voiceIndex);
    inspect(slot.id);
    controllerStore.setState({ last: toast({ kind: "padSelect", padNumber: i + 1, name: slot.name, pct: Math.round(voiceLevel(slot.id) * 100) }) });
    return;
  }
  if (m.voices[i]) {
    m.select(i);
    inspect(m.voices[i].id);
    controllerStore.setState({ last: toast({ kind: "padSelect", padNumber: i + 1, name: m.voices[i].name }) });
  }
}

function triggerMutePad(id: string, name: string): void {
  const curLvl = voiceLevel(id);
  if (curLvl <= 0.01) {
    const prev = savedMuteLevels.get(id);
    setVoiceLevel(id, prev && prev > 0.05 ? prev : 1);
    controllerStore.setState({ last: toast({ kind: "mute", muted: false, name }) });
  } else {
    savedMuteLevels.set(id, curLvl);
    setVoiceLevel(id, 0);
    controllerStore.setState({ last: toast({ kind: "mute", muted: true, name }) });
  }
}

export function saveOnstageVoiceMix(): void {
  const ids = getOnstagePadSlots().map((s) => s.id);
  void saveVoiceMix(ids).then((res) => {
    controllerStore.setState({ last: res.message });
    ensembleStore.setState({ message: res.message });
  });
}

function triggerUtilityPad(i: number, id: string, name: string): boolean {
  if (i === 8) {
    void play(ports.startAudio);
    controllerStore.setState({ last: toast({ kind: "transportPlayPause" }) });
    return true;
  }
  if (i === 9) {
    const nextSolo = !ensembleStore.getState().soloMix;
    inspect(id);
    setSoloMix(nextSolo);
    controllerStore.setState({ last: toast({ kind: "solo", on: nextSolo, name }) });
    return true;
  }
  if (i === 10) {
    triggerMutePad(id, name);
    return true;
  }
  if (i === 11) {
    saveOnstageVoiceMix();
    return true;
  }
  return false;
}

export function triggerPad(i: number): void {
  const m = moppetStore.getState();
  touchControl("pad", i);
  if (i >= 0 && i < 8) return triggerSlotPad(i);
  const cur = m.voices[m.selected];
  if (triggerUtilityPad(i, cur.id, cur.name)) return;
  const action = (["sing", "clap", "jump", "cheer"] as const)[i - 12];
  if (!action) return;
  if (action === "sing") {
    const tr = m.piece.tracks.find((t) => t.id === cur.id);
    const midi = tr?.events[0]?.midi ?? Math.round((cur.register[0] + cur.register[1]) / 2);
    void ports.startAudio();
    void auditionNote(cur, midi, "la", 380);
  }
  controllerStore.setState({
    gesture: { id: cur.id, action, at: performance.now() },
    last: toast({ kind: "action", name: cur.name, action }),
  });
}
