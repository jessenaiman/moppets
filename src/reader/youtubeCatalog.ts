/**
 * Declarative + browser-editable YouTube broadcast catalog for the lightweight Score Reader.
 *
 * Maps any Studio 404 song or skit (`lesson` ID) to a YouTube `videoId` and `beatZeroSec`
 * (the timestamp in the YouTube video where Beat 0 of the score starts; defaults to `0.4s`
 * matching `LEAD_IN` for direct Studio 404 exports, or `0.6s` for `found` Shotcraft master).
 */
import youtubeDefaults from "../../songs/youtube.json";
import { LEAD_IN } from "../choir/timeline.ts";

export interface YouTubeSongEntry {
  videoId: string;
  /** Timestamp in the YouTube video (seconds) where Beat 0 of the score begins. */
  beatZeroSec: number;
  title?: string;
}

const STORAGE_KEY = "moppet-youtube-links-v1";

type RawCatalog = Record<string, { videoId?: string; beatZeroSec?: number; title?: string }>;

export function extractYouTubeVideoId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname === "youtu.be") {
      const seg = url.pathname.split("/").filter(Boolean)[0] ?? "";
      return /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : "";
    }
    const v = url.searchParams.get("v");
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const parts = url.pathname.split("/").filter(Boolean);
    const markerIdx = parts.findIndex((p) => p === "embed" || p === "shorts" || p === "live");
    if (markerIdx >= 0 && parts[markerIdx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
      return parts[markerIdx + 1];
    }
  } catch {
    // fallback regex below
  }
  const m = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
}

export function loadSavedYouTubeLinks(): Record<string, YouTubeSongEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as RawCatalog;
    const out: Record<string, YouTubeSongEntry> = {};
    for (const [key, val] of Object.entries(raw)) {
      if (!val || typeof val !== "object") continue;
      const videoId = extractYouTubeVideoId(val.videoId ?? "");
      if (!videoId) continue;
      out[key] = {
        videoId,
        beatZeroSec: Number.isFinite(val.beatZeroSec) ? Number(val.beatZeroSec) : LEAD_IN,
        title: val.title,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveYouTubeLink(lessonId: string, entry: YouTubeSongEntry | null): Record<string, YouTubeSongEntry> {
  const next = loadSavedYouTubeLinks();
  if (!entry || !entry.videoId) {
    delete next[lessonId];
  } else {
    next[lessonId] = {
      videoId: extractYouTubeVideoId(entry.videoId),
      beatZeroSec: Number.isFinite(entry.beatZeroSec) ? entry.beatZeroSec : LEAD_IN,
      title: entry.title,
    };
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // private browsing
  }
  return next;
}

export function resolveYouTubeEntry(
  lessonId: string,
  savedOverrides: Record<string, YouTubeSongEntry>,
): YouTubeSongEntry | null {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const queryYt = extractYouTubeVideoId(params.get("yt") ?? "");
    if (queryYt) {
      const rawOffset = Number(params.get("offset"));
      const fallbackBeatZero =
        savedOverrides[lessonId]?.beatZeroSec ??
        (youtubeDefaults as RawCatalog)[lessonId]?.beatZeroSec ??
        LEAD_IN;
      return {
        videoId: queryYt,
        beatZeroSec: Number.isFinite(rawOffset) ? rawOffset : fallbackBeatZero,
      };
    }
  }
  if (savedOverrides[lessonId]?.videoId) {
    return savedOverrides[lessonId];
  }
  const def = (youtubeDefaults as RawCatalog)[lessonId];
  const defId = extractYouTubeVideoId(def?.videoId ?? "");
  if (defId) {
    return {
      videoId: defId,
      beatZeroSec: Number.isFinite(def?.beatZeroSec) ? Number(def?.beatZeroSec) : LEAD_IN,
      title: def?.title,
    };
  }
  return null;
}

export function defaultBeatZeroFor(lessonId: string): number {
  const def = (youtubeDefaults as RawCatalog)[lessonId];
  return Number.isFinite(def?.beatZeroSec) ? Number(def?.beatZeroSec) : LEAD_IN;
}
