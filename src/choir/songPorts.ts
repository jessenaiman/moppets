/**
 * Pure domain ports for song/voice persistence, Vite dev-server file bridges, and file downloads (`S-9`).
 * Concrete browser adapters live in `src/ui/songRepository.ts` and `src/ui/voiceMixRepository.ts`.
 */
import type { MoppetVoice } from "./voices.ts";

export interface TextBlobSource {
  text(): Promise<string>;
}

export interface SongStoragePort {
  loadVoices(): unknown;
  saveVoices(voices: readonly MoppetVoice[]): void;
  loadEdits(): Record<string, string>;
  saveEdits(edits: Record<string, string>): void;
  loadDrafts(): Record<string, string>;
  saveDraft(file: string, text: string): void;
  saveLeadSheetToServer(file: string, text: string): Promise<{ ok: boolean; error?: string } | null>;
  saveMidiToServer(file: string, bytes: Uint8Array): Promise<boolean>;
}

export interface SongExportPort {
  downloadFile(filename: string, text: string, mimeType: string): void;
}

export interface VoiceMixPort {
  loadLevels(): Record<string, unknown>;
  saveLevels(levels: Record<string, number>): void;
  clearLevels(): void;
  saveMixToServer(updates: Record<string, number>): Promise<{ ok: boolean; message: string } | null>;
  downloadMixJson(filename: string, jsonText: string): void;
}
