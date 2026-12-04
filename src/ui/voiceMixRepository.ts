/**
 * Outer-circle browser adapter for `VoiceMixPort` (`S-9`).
 * Handles `localStorage` volume trims, Vite dev `/__voices/save`, and JSON mix file downloads.
 */
import type { VoiceMixPort } from "../choir/songPorts.ts";
import { triggerBrowserDownload } from "./songRepository.ts";

const STORAGE = "moppet-character-volumes-v3";
const LEGACY_STORAGES = ["moppet-character-volumes-v2", "moppet-character-volumes-v1"];

export class BrowserVoiceMixRepository implements VoiceMixPort {
  loadLevels(): Record<string, unknown> {
    try {
      for (const legacy of LEGACY_STORAGES) {
        try {
          localStorage.removeItem(legacy);
        } catch {
          // ignore storage block
        }
      }
      return (JSON.parse(localStorage.getItem(STORAGE) ?? "{}") as Record<string, unknown>) ?? {};
    } catch {
      return {};
    }
  }

  saveLevels(levels: Record<string, number>): void {
    try {
      if (Object.keys(levels).length === 0) {
        localStorage.removeItem(STORAGE);
      } else {
        localStorage.setItem(STORAGE, JSON.stringify(levels));
      }
    } catch {
      // session still works without storage
    }
  }

  clearLevels(): void {
    try {
      localStorage.removeItem(STORAGE);
      for (const legacy of LEGACY_STORAGES) localStorage.removeItem(legacy);
    } catch {
      // session still works without storage
    }
  }

  async saveMixToServer(updates: Record<string, number>): Promise<{ ok: boolean; message: string } | null> {
    if (!import.meta.env.DEV) return null;
    try {
      const res = await fetch("/__voices/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ levels: updates }),
      });
      if (!res.ok) return null;
      return { ok: true, message: await res.text() };
    } catch {
      return null;
    }
  }

  downloadMixJson(filename: string, jsonText: string): void {
    triggerBrowserDownload(filename, jsonText, "application/json");
  }
}
