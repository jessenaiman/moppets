import { create } from "zustand";
import { MIX_LEVEL } from "./voices.ts";

const STORAGE = "moppet-character-volumes-v3";
const LEGACY_STORAGES = ["moppet-character-volumes-v2", "moppet-character-volumes-v1"];
export const MAX_VOICE_LEVEL = 1.6;
type Levels = Record<string, number>;

function readLevels(): Levels {
  try {
    for (const legacy of LEGACY_STORAGES) {
      try {
        localStorage.removeItem(legacy);
      } catch {
        /* ignore storage block */
      }
    }
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? "{}");
    const levels: Levels = {};
    for (const [id, value] of Object.entries(saved)) {
      // Never hydrate transient 0 mutes across page reloads.
      if (typeof value === "number" && Number.isFinite(value) && value > 0.01 && value <= MAX_VOICE_LEVEL) {
        levels[id] = value;
      }
    }
    return levels;
  } catch {
    return {};
  }
}

function persistLevels(levels: Levels): void {
  try {
    const persisted: Levels = {};
    for (const [id, value] of Object.entries(levels)) {
      if (typeof value === "number" && Number.isFinite(value) && value > 0.01 && value <= MAX_VOICE_LEVEL) {
        persisted[id] = Number(value.toFixed(3));
      }
    }
    if (Object.keys(persisted).length === 0) {
      localStorage.removeItem(STORAGE);
    } else {
      localStorage.setItem(STORAGE, JSON.stringify(persisted));
    }
  } catch {
    /* Session still works without storage. */
  }
}

export const useVoiceLevels = create<{ levels: Levels; lastSavedAt: number }>(() => ({
  levels: readLevels(),
  lastSavedAt: 0,
}));

export const voiceLevel = (id: string) => useVoiceLevels.getState().levels[id] ?? 1;

export function setVoiceLevel(id: string, value: number) {
  if (!Number.isFinite(value)) return;
  const clamped = Math.max(0, Math.min(MAX_VOICE_LEVEL, value));
  const next = { ...useVoiceLevels.getState().levels };
  if (Math.abs(clamped - 1) < 0.005) {
    delete next[id];
  } else {
    next[id] = Number(clamped.toFixed(3));
  }
  useVoiceLevels.setState({ levels: next });
  persistLevels(next);
}

export function resetVoiceLevels() {
  useVoiceLevels.setState({ levels: {} });
  try {
    localStorage.removeItem(STORAGE);
    for (const legacy of LEGACY_STORAGES) localStorage.removeItem(legacy);
  } catch {
    /* Session still works without storage. */
  }
}

export function unmuteVoices(voiceIds: readonly string[]) {
  const cur = useVoiceLevels.getState().levels;
  let changed = false;
  const next = { ...cur };
  for (const id of voiceIds) {
    if ((next[id] ?? 1) <= 0.01) {
      delete next[id];
      changed = true;
    }
  }
  if (!changed) return;
  useVoiceLevels.setState({ levels: next });
  persistLevels(next);
}

/**
 * Save current character volume trims permanently:
 *  - In local Vite dev (`/__voices/save`), folds non-zero trim multipliers into `src/choir/cast/<id>.ts`
 *    so the calibrated `level` is permanently committed in code and resets trims back to 1.00.
 *  - Outside dev (or if bridge unavailable), persists in `localStorage` and downloads a JSON mix file.
 */
export async function saveVoiceMix(
  voiceIds?: readonly string[],
): Promise<{ ok: boolean; message: string; savedToDisk: boolean }> {
  const cur = useVoiceLevels.getState().levels;
  persistLevels(cur);

  const ids = voiceIds?.length ? [...new Set(voiceIds)] : Object.keys(cur);
  const updates: Record<string, number> = {};
  for (const id of ids) {
    const trim = cur[id];
    if (trim === undefined || trim <= 0.01) continue;
    const base = MIX_LEVEL[id] ?? 1;
    const nextLevel = Number(Math.max(0.25, Math.min(2.4, base * trim)).toFixed(2));
    if (Math.abs(nextLevel - base) >= 0.01) {
      updates[id] = nextLevel;
    }
  }

  if (import.meta.env.DEV && Object.keys(updates).length > 0) {
    try {
      const r = await fetch("/__voices/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ levels: updates }),
      });
      if (r.ok) {
        for (const [id, lvl] of Object.entries(updates)) {
          MIX_LEVEL[id] = lvl;
        }
        const remaining = { ...cur };
        for (const id of Object.keys(updates)) delete remaining[id];
        useVoiceLevels.setState({ levels: remaining, lastSavedAt: Date.now() });
        persistLevels(remaining);
        const text = await r.text();
        return { ok: true, message: text || `Saved cast levels (${Object.keys(updates).join(", ")})`, savedToDisk: true };
      }
    } catch {
      // fall through to browser download
    }
  }

  // Fallback or zero-delta save: persist in browser + download mix JSON
  const payload = {
    version: 1,
    savedAt: new Date().toISOString(),
    baseLevels: MIX_LEVEL,
    userTrims: cur,
  };
  if (typeof document !== "undefined") {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "studio404-voice-mix.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  useVoiceLevels.setState({ lastSavedAt: Date.now() });
  return {
    ok: true,
    message: Object.keys(cur).length
      ? "Saved character volumes in browser & downloaded studio404-voice-mix.json"
      : "Mix levels are already balanced (downloaded studio404-voice-mix.json)",
    savedToDisk: false,
  };
}

export async function loadVoiceMix(file: File): Promise<string> {
  const data = JSON.parse(await file.text()) as { userTrims?: Record<string, number> };
  if (!data || typeof data !== "object" || !data.userTrims) {
    throw new Error("Invalid voice mix JSON file.");
  }
  const next: Levels = {};
  for (const [id, value] of Object.entries(data.userTrims)) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_VOICE_LEVEL) {
      next[id] = Number(value.toFixed(3));
    }
  }
  useVoiceLevels.setState({ levels: next });
  persistLevels(next);
  return `Loaded voice mix (${Object.keys(next).length} trims)`;
}
