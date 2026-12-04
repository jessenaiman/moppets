/**
 * Outer-circle persistence adapter for SongReviewRepository.
 * Syncs with `songs/reviews.json` via Vite dev middleware (`/__reviews`) when running `bun run dev`,
 * with `localStorage` fallback so browser edits also survive in static/preview builds.
 */
import {
  EMPTY_REVIEW_BOOK,
  parseReviewBook,
  type SongReviewBook,
  type SongReviewRepository,
} from "../choir/songReview.ts";

const STORAGE_KEY = "studio404-song-reviews-v1";

function readLocal(): SongReviewBook {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_REVIEW_BOOK;
    return parseReviewBook(JSON.parse(raw));
  } catch {
    return EMPTY_REVIEW_BOOK;
  }
}

function writeLocal(book: SongReviewBook): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(book));
  } catch {
    // ignore private browsing / quota errors
  }
}

export class HybridSongReviewRepository implements SongReviewRepository {
  async load(): Promise<SongReviewBook> {
    if (import.meta.env.DEV) {
      try {
        const res = await fetch("/__reviews");
        if (res.ok) {
          const disk = parseReviewBook(await res.json());
          if (Object.keys(disk.reviews).length > 0) {
            writeLocal(disk);
            return disk;
          }
        }
      } catch {
        // fall through to localStorage
      }
    }
    return readLocal();
  }

  async save(book: SongReviewBook): Promise<void> {
    const clean = parseReviewBook(book);
    writeLocal(clean);
    if (import.meta.env.DEV) {
      try {
        await fetch("/__reviews", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(clean),
        });
      } catch {
        // localStorage already updated
      }
    }
  }
}

export const defaultSongReviewRepository: SongReviewRepository = new HybridSongReviewRepository();
