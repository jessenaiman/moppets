/** Live stage, shared transport, Sheet-Only unmount mode, and Export/Remotion view. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAudio } from "../audio/audio.ts";
import { useStageWorld } from "../stage/stageWorldStore.ts";
import { getCastCharacter } from "../choir/castManifest.ts";
import { setSoloMix } from "../choir/ensemble.ts";
import { useMoppet } from "./choirStores.ts";
import { unmuteVoices, voiceLevel } from "../choir/voiceLevels.ts";
import { canRecordClip } from "../stage/recordClip.ts";
import { defaultWorldForSong } from "../stage/stageGrooveAndFormation.ts";
import { useStageView } from "../stage/stageViewStore.ts";
import {
  CastPartsAuditPanel,
  buildFull21CastAuditSummary,
  usePieceBibleAudit,
} from "./CastPartsAuditPanel.tsx";
import { ChimeraMidiKeys } from "./ChimeraMidiKeys.tsx";
import { ResponsiveSheetMusic } from "./studio/ResponsiveSheetMusic.tsx";
import { SongReviewDialog } from "./studio/SongReviewDialog.tsx";
import { useSongReviewBook } from "./useSongReviewBook.ts";
import { VintageConsoleHeader } from "./studio/VintageConsoleHeader.tsx";
import { VintageControlStrip } from "./studio/VintageControlStrip.tsx";
import { hasReviewContent } from "../choir/songReview.ts";

function isTypingElement(target: EventTarget | null): boolean {
  const el = (target as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function LiveConsole({
  stageNode,
  controllerNode,
  recordingClip = false,
  onToggleRecordClip,
  onDownloadSrt,
  readerMode = false,
}: {
  stageNode: ReactNode;
  controllerNode?: ReactNode;
  recordingClip?: boolean;
  onToggleRecordClip?: () => void;
  onDownloadSrt?: () => void;
  readerMode?: boolean;
  onOpenCast?: () => void;
  onToggleKeyboardDrawer?: () => void;
  cameraFollow?: boolean;
  onToggleCameraFollow?: () => void;
}) {
  const lesson = useMoppet((s) => s.lesson);
  const piece = useMoppet((s) => s.piece);
  const voices = useMoppet((s) => s.voices);
  const studio404 = useMoppet((s) => s.studio404);
  const sheetOnly = useStageView((s) => s.sheetOnly);

  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(true);
  const [bibleOpen, setBibleOpen] = useState(false);
  const [showAllBibles, setShowAllBibles] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const reviewState = useSongReviewBook(undefined, reviewOpen);

  const auditSummary = usePieceBibleAudit(piece, voices, studio404);
  const fullBibleSummary = useMemo(
    () => (showAllBibles ? buildFull21CastAuditSummary(piece, voices, studio404) : auditSummary),
    [showAllBibles, piece, voices, studio404, auditSummary],
  );

  const consoleCast = useMemo(() => {
    if (auditSummary.items.length > 0) return auditSummary.items;
    return voices.slice(0, 8).map((v) => {
      const ch = getCastCharacter(v.id);
      return {
        key: v.id,
        voiceId: v.id,
        artKey: ch?.id ?? v.id,
        displayName: ch?.displayName ?? v.name,
        role: ch?.role ?? v.role,
        roleTier: "downstage" as const,
        color: ch?.color ?? v.color,
        portraitUrl: ch?.portraitUrl ?? `/rehearsal/img/${v.id}-rest.webp`,
        manifest: ch,
        bibleAudit: ch?.bibleAudit,
        hasAudioTrack: true,
        actions: [],
      };
    });
  }, [auditSummary.items, voices]);

  // Apply song's canonical default stage world via shared lookup
  useEffect(() => {
    const world = defaultWorldForSong(lesson);
    if (readerMode || !world || new URLSearchParams(location.search).has("world")) return;
    const previous = useStageWorld.getState().world;
    useStageWorld.getState().setWorld(world);
    return () => {
      if (useStageWorld.getState().world === world) useStageWorld.getState().setWorld(previous);
    };
  }, [lesson, readerMode]);

  const previousLesson = useRef(lesson);
  useEffect(() => {
    if (previousLesson.current === lesson) return;
    previousLesson.current = lesson;
    setSoloMix(false);
    const singingIds = consoleCast.filter((c) => c.hasAudioTrack).map((c) => c.voiceId);
    const checkIds = singingIds.length > 0 ? singingIds : consoleCast.map((c) => c.voiceId);
    if (checkIds.length > 0 && checkIds.every((id) => voiceLevel(id) <= 0.01)) {
      unmuteVoices(checkIds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson, piece.title]);

  // Global `K` shortcut for Keys dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingElement(e.target) || isTypingElement(document.activeElement)) return;
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        setKeyboardOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      className="live-console-theme flex min-h-screen w-full flex-col bg-[#121316] text-[#F4EFE6]"
      data-testid="live-console"
    >
      <VintageConsoleHeader
        scoreOpen={sheetOnly || scoreOpen}
        onToggleScore={(next) => {
          if (sheetOnly && !next) useStageView.getState().setSheetOnly(false);
          setScoreOpen(next);
        }}
        keyboardOpen={keyboardOpen}
        onToggleKeyboard={setKeyboardOpen}
        onOpenBibleAudit={() => setBibleOpen(true)}
        onOpenSongReview={() => setReviewOpen(true)}
        hasSongReview={hasReviewContent(reviewState.book.reviews[lesson])}
        recordingClip={recordingClip}
        onToggleRecordClip={onToggleRecordClip}
        onDownloadSrt={onDownloadSrt}
        canRecord={!readerMode && canRecordClip()}
        readerMode={readerMode}
      />

      <main className="mx-auto flex w-full max-w-[1640px] flex-1 flex-col gap-2.5 p-2 sm:gap-3 sm:p-3">
        {sheetOnly ? (
          /* Sheet-Only Mode: 3D WebGL stage & VintageControlStrip are completely unmounted;
             VexTab's native floating transport pill is the SOLE Play/Pause control! */
          <div
            data-testid="sheet-only-viewport"
            className="relative flex min-h-[calc(100dvh-76px)] w-full flex-1 flex-col"
          >
            <ResponsiveSheetMusic />
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-12 lg:items-stretch ${
              scoreOpen && !keyboardOpen ? "lg:min-h-[calc(100dvh-76px)]" : ""
            }`}
          >
            <div
              className={`flex min-w-0 flex-col gap-2.5 sm:gap-3 ${
                scoreOpen ? "lg:col-span-6" : "lg:col-span-12 lg:mx-auto lg:w-full lg:max-w-[1100px]"
              }`}
            >
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#34302A] bg-[#0B0A09] shadow-lg">
                {stageNode}
              </div>
              <VintageControlStrip cast={consoleCast} />
            </div>

            {scoreOpen && (
              <div className="relative flex h-[min(68dvh,560px)] min-h-[380px] min-w-0 flex-col lg:col-span-6 lg:h-auto lg:min-h-0">
                <div className="flex min-h-0 flex-1 flex-col lg:absolute lg:inset-0">
                  <ResponsiveSheetMusic />
                </div>
              </div>
            )}
          </div>
        )}

        {keyboardOpen && (
          <div data-testid="hardware-keyboard-drawer" className="w-full min-w-0">
            {controllerNode ?? <ChimeraMidiKeys onClose={() => setKeyboardOpen(false)} />}
          </div>
        )}
      </main>

      {/* Cast Bible Audit Dialog */}
      <Dialog open={bibleOpen} onOpenChange={setBibleOpen}>
        <DialogContent className="max-w-4xl border-[#3B362E] bg-[#161513] text-[#F4EFE6] sm:max-w-4xl">
          <DialogHeader className="flex flex-row items-center justify-between gap-2 pr-8">
            <DialogTitle className="text-[#F4EFE6]">
              {showAllBibles
                ? `All ${fullBibleSummary.totalCount} Studio 404 Character Bibles`
                : `Onstage Character Bibles (${auditSummary.totalCount})`}
            </DialogTitle>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setShowAllBibles((v) => !v)}
              className="border-[#3B362E] bg-[#121110] text-[#F4EFE6]"
            >
              {showAllBibles ? "Onstage Only" : `All ${fullBibleSummary.totalCount}`}
            </Button>
          </DialogHeader>
          <div className="h-[65vh]">
            <CastPartsAuditPanel
              summary={showAllBibles ? fullBibleSummary : auditSummary}
              piece={piece}
              fullCastMode={showAllBibles}
            />
          </div>
        </DialogContent>
      </Dialog>

      <SongReviewDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        songId={lesson}
        songTitle={piece.title}
        songMeta={`${piece.key} ${piece.mode} · ${Math.round(piece.bpm)} BPM`}
        book={reviewState.book}
        saveState={reviewState.saveState}
        onCommit={reviewState.commit}
        onFlush={reviewState.flush}
      />
    </div>
  );
}
