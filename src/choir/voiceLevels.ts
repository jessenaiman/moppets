/**
 * Pure domain state and rules for per-character vocal level trims (`S-9`).
 * Zero UI store, browser storage, HTTP, or file-download dependencies.
 */
import type { TextBlobSource, VoiceMixPort } from "./songPorts.ts";
import { createStateBox } from "./stateBox.ts";
import { MIX_LEVEL } from "./voices.ts";

export const MAX_VOICE_LEVEL = 1.6;
export type Levels = Record<string, number>;

export interface VoiceLevelsState {
  levels: Levels;
  lastSavedAt: number;
}

let mixPort: VoiceMixPort | null = null;

export function configureVoiceLevels(port: VoiceMixPort): void {
  mixPort = port;
}

function sanitizeHydratedLevels(saved: Record<string, unknown>): Levels {
  const levels: Levels = {};
  for (const [id, value] of Object.entries(saved)) {
    // Never hydrate transient 0 mutes across page reloads.
    if (typeof value === "number" && Number.isFinite(value) && value > 0.01 && value <= MAX_VOICE_LEVEL) {
      levels[id] = value;
    }
  }
  return levels;
}

function persistLevels(levels: Levels): void {
  if (!mixPort) return;
  const persisted: Levels = {};
  for (const [id, value] of Object.entries(levels)) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0.01 && value <= MAX_VOICE_LEVEL) {
      persisted[id] = Number(value.toFixed(3));
    }
  }
  mixPort.saveLevels(persisted);
}

export const voiceLevelsStore = createStateBox<VoiceLevelsState>(() => ({
  levels: {},
  lastSavedAt: 0,
}));

export function hydrateVoiceLevels(): void {
  if (!mixPort) return;
  voiceLevelsStore.setState({ levels: sanitizeHydratedLevels(mixPort.loadLevels()) });
}

export const voiceLevel = (id: string) => voiceLevelsStore.getState().levels[id] ?? 1;

export function setVoiceLevel(id: string, value: number): void {
  if (!Number.isFinite(value)) return;
  const clamped = Math.max(0, Math.min(MAX_VOICE_LEVEL, value));
  const next = { ...voiceLevelsStore.getState().levels };
  if (Math.abs(clamped - 1) < 0.005) {
    delete next[id];
  } else {
    next[id] = Number(clamped.toFixed(3));
  }
  voiceLevelsStore.setState({ levels: next });
  persistLevels(next);
}

export function resetVoiceLevels(): void {
  voiceLevelsStore.setState({ levels: {} });
  mixPort?.clearLevels();
}

export function unmuteVoices(voiceIds: readonly string[]): void {
  const cur = voiceLevelsStore.getState().levels;
  let changed = false;
  const next = { ...cur };
  for (const id of voiceIds) {
    if ((next[id] ?? 1) <= 0.01) {
      delete next[id];
      changed = true;
    }
  }
  if (!changed) return;
  voiceLevelsStore.setState({ levels: next });
  persistLevels(next);
}

/**
 * Save current character volume trims permanently:
 *  - When the dev server bridge handles `saveMixToServer`, folds non-zero trim multipliers into
 *    `src/choir/cast/<id>.ts` and resets trims back to 1.00.
 *  - Otherwise persists in browser storage and triggers a JSON mix file download via `VoiceMixPort`.
 */
export async function saveVoiceMix(
  voiceIds?: readonly string[],
): Promise<{ ok: boolean; message: string; savedToDisk: boolean }> {
  const cur = voiceLevelsStore.getState().levels;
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

  if (mixPort && Object.keys(updates).length > 0) {
    const serverRes = await mixPort.saveMixToServer(updates);
    if (serverRes?.ok) {
      for (const [id, lvl] of Object.entries(updates)) {
        MIX_LEVEL[id] = lvl;
      }
      const remaining = { ...cur };
      for (const id of Object.keys(updates)) delete remaining[id];
      voiceLevelsStore.setState({ levels: remaining, lastSavedAt: Date.now() });
      persistLevels(remaining);
      return {
        ok: true,
        message: serverRes.message || `Saved cast levels (${Object.keys(updates).join(", ")})`,
        savedToDisk: true,
      };
    }
  }

  const payload = {
    version: 1,
    savedAt: new Date().toISOString(),
    baseLevels: MIX_LEVEL,
    userTrims: cur,
  };
  mixPort?.downloadMixJson("studio404-voice-mix.json", JSON.stringify(payload, null, 2));
  voiceLevelsStore.setState({ lastSavedAt: Date.now() });
  return {
    ok: true,
    message: Object.keys(cur).length
      ? "Saved character volumes in browser & downloaded studio404-voice-mix.json"
      : "Mix levels are already balanced (downloaded studio404-voice-mix.json)",
    savedToDisk: false,
  };
}

export async function loadVoiceMix(file: TextBlobSource | string): Promise<string> {
  const rawText = typeof file === "string" ? file : await file.text();
  const data = JSON.parse(rawText) as { userTrims?: Record<string, number> };
  if (!data || typeof data !== "object" || !data.userTrims) {
    throw new Error("Invalid voice mix JSON file.");
  }
  const next: Levels = {};
  for (const [id, value] of Object.entries(data.userTrims)) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_VOICE_LEVEL) {
      next[id] = Number(value.toFixed(3));
    }
  }
  voiceLevelsStore.setState({ levels: next });
  persistLevels(next);
  return `Loaded voice mix (${Object.keys(next).length} trims)`;
}
