/**
 * Outer-circle browser adapter for `SongStoragePort` and `SongExportPort` (`S-9`),
 * matching the `songReview.ts` + `songReviewRepository.ts` pattern.
 */
import type { SongExportPort, SongStoragePort } from "../choir/songPorts.ts";
import type { MoppetVoice } from "../choir/voices.ts";

const VOICES_KEY = "moppet-voices-v4";
const EDITS_KEY = "moppet-song-edits-v1";
const DRAFTS_KEY = "studio404-rehearsal-drafts-v1";

export function triggerBrowserDownload(filename: string, text: string, mimeType: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class BrowserSongRepository implements SongStoragePort, SongExportPort {
  loadVoices(): unknown {
    try {
      return JSON.parse(localStorage.getItem(VOICES_KEY) ?? "null");
    } catch {
      return null;
    }
  }

  saveVoices(voices: readonly MoppetVoice[]): void {
    try {
      localStorage.setItem(VOICES_KEY, JSON.stringify(voices));
    } catch {
      // ignore private browsing / quota errors
    }
  }

  loadEdits(): Record<string, string> {
    try {
      return (JSON.parse(localStorage.getItem(EDITS_KEY) ?? "{}") as Record<string, string>) ?? {};
    } catch {
      return {};
    }
  }

  saveEdits(edits: Record<string, string>): void {
    try {
      localStorage.setItem(EDITS_KEY, JSON.stringify(edits));
    } catch {
      // ignore private browsing / quota errors
    }
  }

  loadDrafts(): Record<string, string> {
    try {
      return (JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}") as Record<string, string>) ?? {};
    } catch {
      return {};
    }
  }

  saveDraft(file: string, text: string): void {
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify({ ...this.loadDrafts(), [file]: text }));
    } catch {
      // ignore private browsing / quota errors
    }
  }

  async saveLeadSheetToServer(file: string, text: string): Promise<{ ok: boolean; error?: string } | null> {
    if (!import.meta.env.DEV) return null;
    try {
      const res = await fetch("/__songs/save", {
        method: "POST",
        body: JSON.stringify({ file, text }),
      });
      if (res.ok) return { ok: true };
      return { ok: false, error: await res.text() };
    } catch {
      return null;
    }
  }

  async saveMidiToServer(file: string, bytes: Uint8Array): Promise<boolean> {
    if (!import.meta.env.DEV) return false;
    try {
      const res = await fetch(`/__songs/save-midi?file=${encodeURIComponent(file)}`, {
        method: "POST",
        body: bytes as BlobPart,
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  downloadFile(filename: string, text: string, mimeType: string): void {
    triggerBrowserDownload(filename, text, mimeType);
  }
}
