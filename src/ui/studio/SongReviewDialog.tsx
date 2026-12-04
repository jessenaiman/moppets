/**
 * Tasteful Studio 404 modal for per-song review status, individual tasks, and markdown feedback.
 * Uses pure domain operations from `src/choir/songReview.ts` and an injected `SongReviewRepository`.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Eye, ListChecks, PencilLine, Plus, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  addReviewTask,
  exportReviewMarkdown,
  getReviewEntry,
  hasReviewContent,
  removeReviewTask,
  toggleReviewTask,
  updateReviewFeedback,
  updateReviewStatus,
  type ReviewStatus,
  type SongReviewBook,
} from "../../choir/songReview.ts";

const STATUS_OPTIONS: readonly { id: ReviewStatus; label: string; tone: string }[] = [
  { id: "unreviewed", label: "Unreviewed", tone: "border-[#3B362E] bg-[#1E1C19] text-[#B7AEA0]" },
  { id: "needs-work", label: "Needs Work", tone: "border-[#D9A75C]/60 bg-[#2A2114] text-[#F5C56B]" },
  { id: "ready", label: "Ready", tone: "border-[#34D399]/60 bg-[#132920] text-[#34D399]" },
];

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code key={idx} className="rounded bg-[#25221D] px-1 py-0.5 font-mono text-[11px] text-[#F5C56B]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-[#F4EFE6]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length >= 2) {
      return (
        <em key={idx} className="italic text-[#E4DCCE]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function MarkdownPreview({ source }: { readonly source: string }) {
  const nodes = useMemo(() => {
    const lines = source.replace(/\r\n/g, "\n").split("\n");
    const out: ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i]!;
      if (!line.trim()) {
        i++;
        continue;
      }

      if (line.trim().startsWith("```")) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i]!.trim().startsWith("```")) {
          codeLines.push(lines[i]!);
          i++;
        }
        i++;
        out.push(
          <pre
            key={`pre-${i}`}
            className="overflow-x-auto rounded-lg border border-[#2E2B26] bg-[#0E0D0C] p-2.5 font-mono text-[11px] leading-relaxed text-[#E4DCCE]"
          >
            <code>{codeLines.join("\n")}</code>
          </pre>,
        );
        continue;
      }

      const h = /^(#{1,3})\s+(.+)$/.exec(line);
      if (h) {
        const level = h[1]!.length;
        const cls =
          level === 1
            ? "text-sm font-bold tracking-tight text-[#F4EFE6] pt-1"
            : level === 2
              ? "text-xs font-bold uppercase tracking-wider text-[#D9A75C] pt-1"
              : "text-xs font-semibold text-[#34D399]";
        out.push(
          <p key={`h-${i}`} className={cls}>
            {renderInline(h[2]!)}
          </p>,
        );
        i++;
        continue;
      }

      if (line.startsWith("> ")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i]!.startsWith("> ")) {
          quoteLines.push(lines[i]!.slice(2));
          i++;
        }
        out.push(
          <blockquote
            key={`q-${i}`}
            className="border-l-2 border-[#D9A75C]/60 pl-3 text-xs italic text-[#C9C0B2]"
          >
            {renderInline(quoteLines.join(" "))}
          </blockquote>,
        );
        continue;
      }

      if (/^\s*[-*]\s+/.test(line)) {
        const items: { text: string; checked?: boolean }[] = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]!)) {
          const raw = lines[i]!.replace(/^\s*[-*]\s+/, "");
          const cb = /^\[( |x|X)\]\s+(.*)$/.exec(raw);
          if (cb) items.push({ checked: cb[1]!.toLowerCase() === "x", text: cb[2]! });
          else items.push({ text: raw });
          i++;
        }
        out.push(
          <ul key={`ul-${i}`} className="space-y-1 pl-1 text-xs text-[#DFD7C8]">
            {items.map((it, idx) => (
              <li key={idx} className="flex items-start gap-2">
                {it.checked !== undefined ? (
                  <span
                    className={`mt-0.5 inline-flex size-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                      it.checked
                        ? "border-[#34D399]/70 bg-[#142D23] text-[#34D399]"
                        : "border-[#4A443B] bg-[#161513]"
                    }`}
                  >
                    {it.checked ? <Check className="size-2.5" /> : null}
                  </span>
                ) : (
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-[#D9A75C]" />
                )}
                <span className={it.checked ? "text-[#8E8577] line-through" : ""}>{renderInline(it.text)}</span>
              </li>
            ))}
          </ul>,
        );
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i]!)) {
          items.push(lines[i]!.replace(/^\s*\d+\.\s+/, ""));
          i++;
        }
        out.push(
          <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-4 text-xs text-[#DFD7C8]">
            {items.map((it, idx) => (
              <li key={idx}>{renderInline(it)}</li>
            ))}
          </ol>,
        );
        continue;
      }

      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i]!.trim() &&
        !/^(#{1,3}\s+|>\s+|\s*[-*]\s+|\s*\d+\.\s+|```)/.test(lines[i]!)
      ) {
        para.push(lines[i]!);
        i++;
      }
      out.push(
        <p key={`p-${i}`} className="text-xs leading-relaxed text-[#DFD7C8]">
          {renderInline(para.join(" "))}
        </p>,
      );
    }

    return out;
  }, [source]);

  if (!source.trim()) {
    return (
      <p className="text-xs italic text-[#7B7366]">
        No markdown feedback yet. Switch to Write to capture listening notes, mix observations, or lyric tweaks.
      </p>
    );
  }
  return <div className="space-y-2">{nodes}</div>;
}

export function SongReviewDialog({
  open,
  onOpenChange,
  songId,
  songTitle,
  songMeta,
  book,
  saveState,
  onCommit,
  onFlush,
}: {
  readonly open: boolean;
  readonly onOpenChange: (next: boolean) => void;
  readonly songId: string;
  readonly songTitle: string;
  readonly songMeta?: string;
  readonly book: SongReviewBook;
  readonly saveState: "idle" | "saving" | "saved";
  readonly onCommit: (updater: (prev: SongReviewBook) => SongReviewBook, immediate?: boolean) => void;
  readonly onFlush: () => void;
}) {
  const [targetId, setTargetId] = useState(songId);
  const [taskDraft, setTaskDraft] = useState("");
  const [markdownTab, setMarkdownTab] = useState<"write" | "preview">("write");
  const [copied, setCopied] = useState(false);
  const taskInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setTargetId(songId);
  }, [open, songId]);

  const activeSongTitle =
    targetId === songId ? songTitle : (book.reviews[targetId]?.songTitle ?? targetId);
  const entry = useMemo(
    () => getReviewEntry(book, targetId, activeSongTitle),
    [book, targetId, activeSongTitle],
  );

  const reviewedSongs = useMemo(
    () =>
      Object.values(book.reviews)
        .filter((r) => hasReviewContent(r) && r.songId !== songId)
        .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "")),
    [book.reviews, songId],
  );

  const doneCount = entry.tasks.filter((t) => t.done).length;

  const handleClose = () => {
    onFlush();
    onOpenChange(false);
  };

  const handleAddTask = () => {
    if (!taskDraft.trim()) return;
    onCommit((prev) => addReviewTask(prev, targetId, activeSongTitle, taskDraft, "user"), true);
    setTaskDraft("");
  };

  const handleCopyMarkdown = () => {
    const md = exportReviewMarkdown(entry);
    void navigator.clipboard?.writeText(md).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onFlush();
        onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          taskInputRef.current?.focus();
        }}
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col gap-0 overflow-hidden border-[#3B362E] bg-[#161513] p-0 text-[#F4EFE6] shadow-2xl sm:max-w-2xl"
      >
        <DialogHeader className="flex flex-row items-start justify-between gap-3 border-b border-[#2E2B26] bg-[#181614] px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="truncate text-base font-bold text-[#F4EFE6]">
                {activeSongTitle}
              </DialogTitle>
              {songMeta && targetId === songId ? (
                <span className="rounded-md border border-[#34302A] bg-[#121110] px-2 py-0.5 font-mono text-[10px] text-[#B7AEA0]">
                  {songMeta}
                </span>
              ) : null}
              <span className="text-[10px] font-medium text-[#8E8577]">
                {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
              </span>
            </div>
            <DialogDescription className="text-xs text-[#9C9284]">
              Song review, individual tasks, and shared markdown feedback
            </DialogDescription>
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                data-testid="close-song-review"
                aria-label="Close song review"
                onClick={handleClose}
                className="shrink-0 rounded-full border border-[#34302A] bg-[#1E1C19] text-[#B7AEA0] hover:border-[#D9A75C] hover:bg-[#26231E] hover:text-[#F4EFE6] cursor-pointer"
              >
                <X className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Close</TooltipContent>
          </Tooltip>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Status + Other Reviewed Songs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Song review status">
              {STATUS_OPTIONS.map((opt) => {
                const active = entry.status === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onCommit((prev) => updateReviewStatus(prev, targetId, activeSongTitle, opt.id), true)
                    }
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? opt.tone
                        : "border-[#2D2A24] bg-[#121110] text-[#7F7668] hover:border-[#3B362E] hover:text-[#C9C0B2]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {reviewedSongs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTargetId(songId)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                    targetId === songId
                      ? "border-[#D9A75C]/60 bg-[#262015] text-[#D9A75C]"
                      : "border-[#2E2B26] bg-[#121110] text-[#9C9284] hover:text-[#F4EFE6]"
                  }`}
                >
                  Current
                </button>
                {reviewedSongs.slice(0, 4).map((r) => (
                  <button
                    key={r.songId}
                    type="button"
                    onClick={() => setTargetId(r.songId)}
                    className={`max-w-[130px] truncate rounded-md border px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                      targetId === r.songId
                        ? "border-[#D9A75C]/60 bg-[#262015] text-[#D9A75C]"
                        : "border-[#2E2B26] bg-[#121110] text-[#9C9284] hover:text-[#F4EFE6]"
                    }`}
                  >
                    {r.songTitle || r.songId}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Individual Tasks */}
          <section className="space-y-2.5 rounded-xl border border-[#2E2B26] bg-[#121110] p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4EFE6]">
                <ListChecks className="size-3.5 text-[#34D399]" />
                <span>Individual Tasks</span>
              </div>
              <span className="font-mono text-[11px] text-[#9C9284]">
                {entry.tasks.length ? `${doneCount}/${entry.tasks.length} done` : "0 tasks"}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddTask();
              }}
              className="flex items-center gap-2"
            >
              <Input
                ref={taskInputRef}
                value={taskDraft}
                onChange={(e) => setTaskDraft(e.target.value)}
                placeholder="Add an individual task for this song…"
                aria-label="New song task"
                className="h-8 border-[#34302A] bg-[#181614] text-xs text-[#F4EFE6] placeholder:text-[#756D60]"
              />
              <Button
                type="submit"
                variant="outline"
                size="icon-sm"
                aria-label="Add task"
                disabled={!taskDraft.trim()}
                className="size-8 shrink-0 border-[#3B362E] bg-[#1E1C19] text-[#34D399] hover:border-[#34D399]/60 hover:bg-[#172821] cursor-pointer"
              >
                <Plus className="size-3.5" />
              </Button>
            </form>

            {entry.tasks.length > 0 ? (
              <ul className="space-y-1.5">
                {entry.tasks.map((task) => (
                  <li
                    key={task.id}
                    className="group flex items-start gap-2 rounded-lg border border-[#26231E] bg-[#171512] px-2.5 py-2 transition hover:border-[#3B362E]"
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={task.done}
                      aria-label={task.done ? `Mark "${task.text}" incomplete` : `Mark "${task.text}" done`}
                      onClick={() => onCommit((prev) => toggleReviewTask(prev, targetId, task.id), true)}
                      className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                        task.done
                          ? "border-[#34D399] bg-[#143227] text-[#34D399]"
                          : "border-[#4B4439] bg-[#121110] text-transparent hover:border-[#D9A75C]"
                      }`}
                    >
                      <Check className="size-3" />
                    </button>

                    <span
                      className={`flex-1 text-xs leading-relaxed ${
                        task.done ? "text-[#7D7568] line-through" : "text-[#ECE4D6]"
                      }`}
                    >
                      {task.text}
                    </span>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        task.author === "agent"
                          ? "bg-[#15252B] text-[#38BDF8]"
                          : "bg-[#24201A] text-[#D9A75C]"
                      }`}
                    >
                      {task.author === "agent" ? <Sparkles className="size-2.5" /> : null}
                      {task.author === "agent" ? "Antigravity" : "You"}
                    </span>

                    <button
                      type="button"
                      aria-label={`Delete task "${task.text}"`}
                      onClick={() => onCommit((prev) => removeReviewTask(prev, targetId, task.id), true)}
                      className="rounded p-1 text-[#6E665A] opacity-60 transition hover:bg-[#2A1C1A] hover:text-[#EF4444] group-hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-1 text-xs text-[#7B7366]">
                No tasks yet — add one above for mix tweaks, lyric timing, or stage cues.
              </p>
            )}
          </section>

          {/* Markdown Feedback Block */}
          <section className="space-y-2.5 rounded-xl border border-[#2E2B26] bg-[#121110] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F4EFE6]">Feedback (Markdown)</span>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-[#2E2B26] bg-[#181614] p-0.5">
                  <button
                    type="button"
                    onClick={() => setMarkdownTab("write")}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer ${
                      markdownTab === "write" ? "bg-[#2A251E] text-[#F4EFE6]" : "text-[#8E8577] hover:text-[#F4EFE6]"
                    }`}
                  >
                    <PencilLine className="size-3" />
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarkdownTab("preview")}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer ${
                      markdownTab === "preview" ? "bg-[#2A251E] text-[#F4EFE6]" : "text-[#8E8577] hover:text-[#F4EFE6]"
                    }`}
                  >
                    <Eye className="size-3" />
                    Preview
                  </button>
                </div>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      aria-label="Copy review as markdown"
                      onClick={handleCopyMarkdown}
                      className="size-7 border-[#2E2B26] bg-[#181614] text-[#B7AEA0] hover:border-[#D9A75C] hover:text-[#F4EFE6] cursor-pointer"
                    >
                      {copied ? <Check className="size-3 text-[#34D399]" /> : <Copy className="size-3" />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{copied ? "Copied!" : "Copy markdown"}</TooltipContent>
                </Tooltip>
              </div>
            </div>

            {markdownTab === "write" ? (
              <Textarea
                value={entry.feedbackMarkdown}
                onChange={(e) =>
                  onCommit(
                    (prev) => updateReviewFeedback(prev, targetId, activeSongTitle, e.target.value),
                    false,
                  )
                }
                onBlur={onFlush}
                placeholder={`## Listening Notes\n- Vocal clarity & phrasing...\n- MIDI / VexTab score alignment...\n- Stage blocking or camera cues...`}
                aria-label="Song feedback markdown"
                className="min-h-[175px] resize-y border-[#34302A] bg-[#161513] font-mono text-xs leading-relaxed text-[#F4EFE6] placeholder:text-[#6E665A]"
              />
            ) : (
              <div className="min-h-[175px] rounded-lg border border-[#2A2620] bg-[#161513] p-3">
                <MarkdownPreview source={entry.feedbackMarkdown} />
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
