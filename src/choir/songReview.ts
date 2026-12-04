/**
 * Pure domain model, state transitions, and repository port for Studio 404 song reviews,
 * individual tasks, and markdown feedback. Zero browser, DOM, React, or transport dependencies.
 */

export type ReviewAuthor = "user" | "agent";
export type ReviewStatus = "unreviewed" | "needs-work" | "ready";

export interface SongReviewTask {
  readonly id: string;
  readonly text: string;
  readonly done: boolean;
  readonly author: ReviewAuthor;
  readonly createdAt: string;
}

export interface SongReviewEntry {
  readonly songId: string;
  readonly songTitle: string;
  readonly status: ReviewStatus;
  readonly tasks: readonly SongReviewTask[];
  readonly feedbackMarkdown: string;
  readonly updatedAt: string;
}

export interface SongReviewBook {
  readonly version: 1;
  readonly reviews: Readonly<Record<string, SongReviewEntry>>;
}

/** Persistence port owned by the inner circle; implemented by outer adapters. */
export interface SongReviewRepository {
  load(): Promise<SongReviewBook>;
  save(book: SongReviewBook): Promise<void>;
}

export const EMPTY_REVIEW_BOOK: SongReviewBook = { version: 1, reviews: {} };

export function emptyReview(songId: string, songTitle: string, now = new Date().toISOString()): SongReviewEntry {
  return {
    songId,
    songTitle,
    status: "unreviewed",
    tasks: [],
    feedbackMarkdown: "",
    updatedAt: now,
  };
}

export function getReviewEntry(book: SongReviewBook, songId: string, songTitle: string): SongReviewEntry {
  const existing = book.reviews[songId];
  if (!existing) return emptyReview(songId, songTitle, "");
  return existing.songTitle ? existing : { ...existing, songTitle };
}

function withEntry(book: SongReviewBook, entry: SongReviewEntry): SongReviewBook {
  return {
    version: 1,
    reviews: {
      ...book.reviews,
      [entry.songId]: entry,
    },
  };
}

export function addReviewTask(
  book: SongReviewBook,
  songId: string,
  songTitle: string,
  text: string,
  author: ReviewAuthor = "user",
  taskId?: string,
  now = new Date().toISOString(),
): SongReviewBook {
  const clean = text.trim();
  if (!clean) return book;
  const current = getReviewEntry(book, songId, songTitle);
  const id = taskId?.trim() || `${songId}-${Date.now().toString(36)}-${current.tasks.length + 1}`;
  const next: SongReviewEntry = {
    ...current,
    songTitle: songTitle || current.songTitle,
    tasks: [...current.tasks, { id, text: clean, done: false, author, createdAt: now }],
    updatedAt: now,
  };
  return withEntry(book, next);
}

export function toggleReviewTask(
  book: SongReviewBook,
  songId: string,
  taskId: string,
  now = new Date().toISOString(),
): SongReviewBook {
  const current = book.reviews[songId];
  if (!current) return book;
  let changed = false;
  const tasks = current.tasks.map((t) => {
    if (t.id !== taskId) return t;
    changed = true;
    return { ...t, done: !t.done };
  });
  if (!changed) return book;
  return withEntry(book, { ...current, tasks, updatedAt: now });
}

export function removeReviewTask(
  book: SongReviewBook,
  songId: string,
  taskId: string,
  now = new Date().toISOString(),
): SongReviewBook {
  const current = book.reviews[songId];
  if (!current) return book;
  const tasks = current.tasks.filter((t) => t.id !== taskId);
  if (tasks.length === current.tasks.length) return book;
  return withEntry(book, { ...current, tasks, updatedAt: now });
}

export function updateReviewFeedback(
  book: SongReviewBook,
  songId: string,
  songTitle: string,
  feedbackMarkdown: string,
  now = new Date().toISOString(),
): SongReviewBook {
  const current = getReviewEntry(book, songId, songTitle);
  if (current.feedbackMarkdown === feedbackMarkdown && current.songTitle === songTitle) return book;
  return withEntry(book, {
    ...current,
    songTitle: songTitle || current.songTitle,
    feedbackMarkdown,
    updatedAt: now,
  });
}

export function updateReviewStatus(
  book: SongReviewBook,
  songId: string,
  songTitle: string,
  status: ReviewStatus,
  now = new Date().toISOString(),
): SongReviewBook {
  const current = getReviewEntry(book, songId, songTitle);
  if (current.status === status && current.songTitle === songTitle) return book;
  return withEntry(book, {
    ...current,
    songTitle: songTitle || current.songTitle,
    status,
    updatedAt: now,
  });
}

export function hasReviewContent(entry: SongReviewEntry | undefined): boolean {
  if (!entry) return false;
  return entry.tasks.length > 0 || entry.feedbackMarkdown.trim().length > 0 || entry.status !== "unreviewed";
}

function isStatus(v: unknown): v is ReviewStatus {
  return v === "unreviewed" || v === "needs-work" || v === "ready";
}

function isAuthor(v: unknown): v is ReviewAuthor {
  return v === "user" || v === "agent";
}

export function parseReviewBook(raw: unknown): SongReviewBook {
  if (!raw || typeof raw !== "object") return EMPTY_REVIEW_BOOK;
  const obj = raw as { reviews?: unknown };
  if (!obj.reviews || typeof obj.reviews !== "object") return EMPTY_REVIEW_BOOK;

  const out: Record<string, SongReviewEntry> = {};
  for (const [key, val] of Object.entries(obj.reviews as Record<string, unknown>)) {
    if (!/^[a-z0-9_-]{1,80}$/i.test(key) || !val || typeof val !== "object") continue;
    const item = val as Record<string, unknown>;
    const rawTasks = Array.isArray(item.tasks) ? item.tasks : [];
    const tasks: SongReviewTask[] = [];
    for (const t of rawTasks) {
      if (!t || typeof t !== "object") continue;
      const tr = t as Record<string, unknown>;
      const id = typeof tr.id === "string" ? tr.id.trim() : "";
      const text = typeof tr.text === "string" ? tr.text.trim() : "";
      if (!id || !text) continue;
      tasks.push({
        id,
        text,
        done: Boolean(tr.done),
        author: isAuthor(tr.author) ? tr.author : "user",
        createdAt: typeof tr.createdAt === "string" ? tr.createdAt : "",
      });
    }
    out[key] = {
      songId: typeof item.songId === "string" && item.songId.trim() ? item.songId.trim() : key,
      songTitle: typeof item.songTitle === "string" ? item.songTitle : key,
      status: isStatus(item.status) ? item.status : "unreviewed",
      tasks,
      feedbackMarkdown: typeof item.feedbackMarkdown === "string" ? item.feedbackMarkdown : "",
      updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : "",
    };
  }
  return { version: 1, reviews: out };
}

export function exportReviewMarkdown(entry: SongReviewEntry): string {
  const statusLabel =
    entry.status === "ready" ? "Ready" : entry.status === "needs-work" ? "Needs Work" : "Unreviewed";
  const lines: string[] = [`# ${entry.songTitle || entry.songId}`, `Status: **${statusLabel}**`];
  if (entry.tasks.length > 0) {
    lines.push("", "## Tasks");
    for (const t of entry.tasks) {
      const who = t.author === "agent" ? " _(Antigravity)_" : "";
      lines.push(`- [${t.done ? "x" : " "}] ${t.text}${who}`);
    }
  }
  if (entry.feedbackMarkdown.trim()) {
    lines.push("", "## Feedback", entry.feedbackMarkdown.trim());
  }
  return lines.join("\n");
}
