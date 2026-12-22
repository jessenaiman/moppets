import { moppetStore } from "../store.ts";
import type { OnstagePadSlot } from "./types.ts";

const CONTROLS = [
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

export const byKey = new Map(CONTROLS.map((c) => [c[0] as ControlKey, c]));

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

export const LAUNCHKEY_DRUM_TOP_ROW = [40, 41, 42, 43, 48, 49, 50, 51] as const;
export const LAUNCHKEY_DRUM_BOT_ROW = [36, 37, 38, 39, 44, 45, 46, 47] as const;

export function sanitizeSavedMap(saved: Record<string, unknown> | null): Record<number, ControlKey> {
  if (saved && typeof saved === "object" && Object.values(saved).every((k) => byKey.has(k as ControlKey))) {
    const out: Record<number, ControlKey> = { ...DEFAULT_MAP };
    for (const [cc, k] of Object.entries(saved)) out[Number(cc)] = k as ControlKey;
    return out;
  }
  return { ...DEFAULT_MAP };
}

export function resolveLaunchkeyPadIndex(channel: number, note: number): number {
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
