import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY_REVIEW_BOOK, type SongReviewBook, type SongReviewRepository } from "../choir/songReview.ts";
import { defaultSongReviewRepository } from "./songReviewRepository.ts";

export function useSongReviewBook(
  repository: SongReviewRepository = defaultSongReviewRepository,
  reloadSignal?: unknown,
) {
  const [book, setBook] = useState<SongReviewBook>(EMPTY_REVIEW_BOOK);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const bookRef = useRef(book);
  bookRef.current = book;
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void repository.load().then((loaded) => {
      if (!cancelled) setBook(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [repository, reloadSignal]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistNow = useCallback(
    async (next: SongReviewBook) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      setSaveState("saving");
      await repository.save(next);
      setSaveState("saved");
    },
    [repository],
  );

  const commit = useCallback(
    (updater: (prev: SongReviewBook) => SongReviewBook, immediate = true) => {
      const next = updater(bookRef.current);
      if (next === bookRef.current) return;
      bookRef.current = next;
      setBook(next);
      if (immediate) {
        void persistNow(next);
      } else {
        setSaveState("saving");
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
          void persistNow(bookRef.current);
        }, 320);
      }
    },
    [persistNow],
  );

  const flush = useCallback(() => {
    if (saveTimerRef.current) {
      void persistNow(bookRef.current);
    }
  }, [persistNow]);

  return { book, saveState, commit, flush };
}
