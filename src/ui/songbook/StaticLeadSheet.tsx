/**
 * Static VexFlow 5.11.0 lead-sheet engraving for the Songbook & Storyboard spread,
 * sharing the single `vexScore.ts` `EasyScore.compose` + `Sheet` engine.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Piece } from "../../choir/music.ts";
import { CAST } from "../../choir/voices.ts";
import { renderVexScoreSheet } from "../vexScore.ts";

export function StaticLeadSheet({ piece, compact = false }: { piece: Piece; compact?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(compact ? 560 : 820);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      import("../../audio/g2p.ts").then(({ g2p }) => g2p.load()),
      document.fonts?.ready ?? Promise.resolve(),
    ])
      .then(() => {
        if (mounted) setReady(true);
      })
      .catch(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(320, Math.floor(el.clientWidth) - 16));
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!hostRef.current || !ready || piece.kind === "skit") return;
    try {
      renderVexScoreSheet(hostRef.current, piece, width, {
        voices: CAST,
        studio404: true,
        inkTheme: "paper",
        lyricsReady: ready,
        visibleVoiceIds: "all",
        layoutMode: "condensed",
        showBand: false,
      });
    } catch (err) {
      console.error("StaticLeadSheet compose error:", err);
    }
  }, [piece, width, ready]);

  if (piece.kind === "skit") return null;

  return (
    <div
      ref={wrapRef}
      data-testid="static-lead-sheet"
      className="w-full overflow-hidden rounded-xl border border-[#DFD4BF] bg-[#FAF5E8] p-2 shadow-xs"
    >
      <div ref={hostRef} className="w-full" />
    </div>
  );
}
