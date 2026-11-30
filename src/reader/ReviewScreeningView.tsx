/**
 * Stripped-down Unlisted YouTube Screening & Triage View (`/?review` or `/review`).
 *
 * Intentionally omits all Studio 404 / CHIMERA synth, mixer, MIDI keyboard, and sheet-music
 * controls so clips from the Unlisted playlist can be reviewed side-by-side to decide whether
 * each cut is Ready to Publish or Needs Refine first.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Film,
  Link2,
  ListVideo,
  RotateCcw,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import {
  formatReviewSummaryMarkdown,
  loadReviewTriage,
  playlistUrlFor,
  REVIEW_CATALOG,
  saveReviewTriage,
  youtubeEmbedUrlFor,
  youtubePlaylistEmbedUrlFor,
  youtubeWatchUrlFor,
  type ClipTriageState,
  type ReviewClipEntry,
  type ReviewVerdict,
} from "./reviewCatalog.ts";

type TriageFilter = "all" | ReviewVerdict;

function isTypingTarget(target: EventTarget | null): boolean {
  const el = (target as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

function initialClipSlug(clips: readonly ReviewClipEntry[]): string {
  if (typeof window === "undefined") return clips[0]?.slug ?? "";
  const requested = new URLSearchParams(window.location.search).get("clip");
  if (requested && clips.some((c) => c.slug === requested || c.videoId === requested)) {
    const match = clips.find((c) => c.slug === requested || c.videoId === requested);
    if (match) return match.slug;
  }
  return clips[0]?.slug ?? "";
}

function verdictBadgeClass(verdict: ReviewVerdict): string {
  if (verdict === "publish") {
    return "border-[#34D399]/50 bg-[#102B22] text-[#34D399]";
  }
  if (verdict === "refine") {
    return "border-[#F59E0B]/55 bg-[#2D1F0D] text-[#FBBF24]";
  }
  return "border-[#353029] bg-[#161411] text-[#A89F91]";
}

function verdictLabel(verdict: ReviewVerdict): string {
  if (verdict === "publish") return "Ready to Publish";
  if (verdict === "refine") return "Refine First";
  return "Unreviewed";
}

export function ReviewScreeningView() {
  const catalog = REVIEW_CATALOG;
  const [selectedSlug, setSelectedSlug] = useState<string>(() => initialClipSlug(catalog.clips));
  const [playlistMode, setPlaylistMode] = useState(false);
  const [filter, setFilter] = useState<TriageFilter>("all");
  const [triage, setTriage] = useState<Record<string, ClipTriageState>>(() => loadReviewTriage());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const clips = catalog.clips;
  const filteredClips = useMemo(() => {
    if (filter === "all") return clips;
    return clips.filter((c) => (triage[c.slug]?.verdict ?? "pending") === filter);
  }, [clips, filter, triage]);

  const activeClip = useMemo(
    () => clips.find((c) => c.slug === selectedSlug) ?? clips[0] ?? null,
    [clips, selectedSlug],
  );

  const activeFilteredIdx = useMemo(() => {
    if (!activeClip) return 0;
    const idx = filteredClips.findIndex((c) => c.slug === activeClip.slug);
    return idx >= 0 ? idx : 0;
  }, [filteredClips, activeClip]);

  const selectClip = useCallback((slug: string) => {
    setPlaylistMode(false);
    setSelectedSlug(slug);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("review", "");
      url.searchParams.set("clip", slug);
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);

  const stepClip = useCallback(
    (delta: number) => {
      const list = filteredClips.length > 0 ? filteredClips : clips;
      if (!list.length) return;
      const idx = activeClip ? list.findIndex((c) => c.slug === activeClip.slug) : -1;
      const nextIdx = idx < 0 ? 0 : (idx + delta + list.length) % list.length;
      const target = list[nextIdx];
      if (target) selectClip(target.slug);
    },
    [filteredClips, clips, activeClip, selectClip],
  );

  const setVerdict = useCallback((slug: string, verdict: ReviewVerdict) => {
    setTriage((prev) => {
      const current = prev[slug] ?? { verdict: "pending", notes: "" };
      const next: Record<string, ClipTriageState> = {
        ...prev,
        [slug]: {
          ...current,
          verdict,
          updatedAt: new Date().toISOString(),
        },
      };
      saveReviewTriage(next);
      return next;
    });
  }, []);

  const setNotes = useCallback((slug: string, notes: string) => {
    setTriage((prev) => {
      const current = prev[slug] ?? { verdict: "pending", notes: "" };
      const next: Record<string, ClipTriageState> = {
        ...prev,
        [slug]: {
          ...current,
          notes,
          updatedAt: new Date().toISOString(),
        },
      };
      saveReviewTriage(next);
      return next;
    });
  }, []);

  const copyText = useCallback((key: string, text: string) => {
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        stepClip(-1);
      } else if (e.key === "ArrowRight" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        stepClip(1);
      } else if (activeClip && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setVerdict(activeClip.slug, "publish");
      } else if (activeClip && e.key.toLowerCase() === "r") {
        e.preventDefault();
        setVerdict(activeClip.slug, "refine");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stepClip, activeClip, setVerdict]);

  const counts = useMemo(() => {
    let publish = 0;
    let refine = 0;
    let pending = 0;
    for (const c of clips) {
      const v = triage[c.slug]?.verdict ?? "pending";
      if (v === "publish") publish++;
      else if (v === "refine") refine++;
      else pending++;
    }
    return { publish, refine, pending };
  }, [clips, triage]);

  const playlistUrl = playlistUrlFor(catalog.playlistId);
  const activeState = activeClip ? (triage[activeClip.slug] ?? { verdict: "pending", notes: "" }) : null;
  const activeEmbedUrl = playlistMode
    ? youtubePlaylistEmbedUrlFor(catalog.playlistId)
    : activeClip
      ? youtubeEmbedUrlFor(activeClip.videoId, catalog.playlistId)
      : "";
  const activeWatchUrl = activeClip ? youtubeWatchUrlFor(activeClip.videoId, catalog.playlistId) : "";
  const currentClipDeepLink =
    typeof window !== "undefined" && activeClip
      ? `${window.location.origin}/?review&clip=${encodeURIComponent(activeClip.slug)}`
      : "";

  return (
    <div
      data-testid="review-screening-view"
      className="min-h-screen w-full bg-[#101114] text-[#F4EFE6] flex flex-col"
    >
      {/* Minimal Header — zero synth, mixer, or score controls */}
      <header className="border-b border-[#2A2621] bg-[#161412] px-4 py-2.5">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="size-2 shrink-0 rounded-full bg-[#D9A75C]" aria-hidden="true" />
            <span className="text-sm font-bold tracking-[0.14em] text-[#F4EFE6]">STUDIO 404</span>
            <span className="rounded bg-[#26211A] px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-[#D9A75C]">
              REVIEW SCREENING
            </span>
            <span className="hidden truncate text-xs text-[#A89F91] sm:inline">
              {catalog.playlistTitle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="hidden items-center gap-2 rounded-lg border border-[#2C2822] bg-[#11100E] px-2.5 py-1 font-mono text-[11px] md:inline-flex">
              <span className="text-[#34D399]">{counts.publish} Publish</span>
              <span className="text-[#575046]">·</span>
              <span className="text-[#FBBF24]">{counts.refine} Refine</span>
              <span className="text-[#575046]">·</span>
              <span className="text-[#A89F91]">{counts.pending} Pending</span>
            </div>

            {playlistUrl && (
              <>
                <button
                  type="button"
                  onClick={() => copyText("playlist", playlistUrl)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#353029] bg-[#1C1915] px-2.5 py-1.5 font-semibold text-[#E8DFD1] hover:border-[#D9A75C] cursor-pointer"
                >
                  {copiedKey === "playlist" ? <Check className="size-3.5 text-[#34D399]" /> : <Link2 className="size-3.5 text-[#D9A75C]" />}
                  {copiedKey === "playlist" ? "Copied Playlist Link" : "Copy Playlist Link"}
                </button>
                <a
                  href={playlistUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#353029] bg-[#1C1915] px-2.5 py-1.5 font-semibold text-[#D9A75C] no-underline hover:border-[#D9A75C]"
                >
                  <ListVideo className="size-3.5" />
                  Unlisted Playlist
                  <ExternalLink className="size-3" />
                </a>
              </>
            )}

            <a
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C2822] bg-[#121110] px-2.5 py-1.5 text-[#B7AEA0] no-underline hover:border-[#493D2D] hover:text-[#F4EFE6]"
            >
              <SlidersHorizontal className="size-3.5" />
              Score Reader
            </a>
          </div>
        </div>
      </header>

      {/* Main Screening Workspace */}
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 p-4 lg:grid lg:grid-cols-12 lg:items-start">
        {/* Left: Player + Clip Switcher + Publish/Refine Verdict */}
        <section className="flex min-w-0 flex-col gap-3 lg:col-span-8">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#2E2A24] bg-black shadow-xl">
            {activeEmbedUrl ? (
              <iframe
                key={activeEmbedUrl}
                src={activeEmbedUrl}
                title={playlistMode ? catalog.playlistTitle : activeClip?.title ?? "YouTube Review Player"}
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-[#A89F91]">
                <Film className="size-8 text-[#D9A75C]" />
                <p className="m-0 font-semibold text-[#F4EFE6]">
                  {activeClip ? `${activeClip.title} is not linked to a YouTube ID yet.` : "No clips configured."}
                </p>
                <p className="m-0 text-xs text-[#8D8477]">
                  Add the unlisted `videoId` in `songs/youtube-review.json` to play this clip here.
                </p>
              </div>
            )}
          </div>

          {/* Minimal Clip Switcher & Link Bar */}
          {activeClip && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2C2822] bg-[#161412] px-3 py-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepClip(-1)}
                  aria-label="Previous clip"
                  data-testid="review-prev-clip"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#353029] bg-[#1E1B17] px-2.5 py-1.5 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] cursor-pointer"
                >
                  <ChevronLeft className="size-4" />
                  Prev
                </button>
                <span className="px-2 font-mono text-xs text-[#B7AEA0]">
                  {filteredClips.length > 0 ? activeFilteredIdx + 1 : 0} / {filteredClips.length || clips.length}
                </span>
                <button
                  type="button"
                  onClick={() => stepClip(1)}
                  aria-label="Next clip"
                  data-testid="review-next-clip"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#353029] bg-[#1E1B17] px-2.5 py-1.5 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] cursor-pointer"
                >
                  Next
                  <ChevronRight className="size-4" />
                </button>
                <span className="ml-2 hidden font-mono text-[11px] text-[#7D7569] sm:inline">
                  Keys: ← / → switch · P publish · R refine
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {currentClipDeepLink && (
                  <button
                    type="button"
                    onClick={() => copyText("clip-link", currentClipDeepLink)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#353029] bg-[#1C1915] px-2.5 py-1.5 text-xs font-semibold text-[#D8D0C3] hover:border-[#D9A75C] cursor-pointer"
                  >
                    {copiedKey === "clip-link" ? <Check className="size-3.5 text-[#34D399]" /> : <Copy className="size-3.5" />}
                    {copiedKey === "clip-link" ? "Copied Link" : "Copy Clip URL"}
                  </button>
                )}
                {activeWatchUrl && (
                  <a
                    href={activeWatchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#353029] bg-[#1C1915] px-2.5 py-1.5 text-xs font-semibold text-[#F4EFE6] no-underline hover:border-[#D9A75C]"
                  >
                    Watch on YouTube
                    <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Publish vs Refine Triage Card */}
          {activeClip && activeState && (
            <div className="flex flex-col gap-3 rounded-xl border border-[#2C2822] bg-[#161412] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="m-0 text-base font-bold text-[#FAF5EB] sm:text-lg">
                      {playlistMode ? catalog.playlistTitle : activeClip.title}
                    </h1>
                    {!playlistMode && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${verdictBadgeClass(activeState.verdict)}`}
                      >
                        {verdictLabel(activeState.verdict)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 mb-0 text-xs text-[#B7AEA0]">
                    {activeClip.subtitle} · {activeClip.duration} · {activeClip.resolution} ({activeClip.aspect})
                  </p>
                  <p className="mt-1 mb-0 font-mono text-[11px] text-[#7D7569] truncate">
                    {activeClip.sourcePath}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="verdict-publish"
                    aria-pressed={activeState.verdict === "publish"}
                    onClick={() => setVerdict(activeClip.slug, "publish")}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      activeState.verdict === "publish"
                        ? "border-[#34D399] bg-[#13382B] text-[#6EE7B7]"
                        : "border-[#353029] bg-[#1B1915] text-[#D8D0C3] hover:border-[#34D399]/70"
                    }`}
                  >
                    <CheckCircle2 className="size-3.5" />
                    Ready to Publish
                  </button>

                  <button
                    type="button"
                    data-testid="verdict-refine"
                    aria-pressed={activeState.verdict === "refine"}
                    onClick={() => setVerdict(activeClip.slug, "refine")}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      activeState.verdict === "refine"
                        ? "border-[#F59E0B] bg-[#36240D] text-[#FCD34D]"
                        : "border-[#353029] bg-[#1B1915] text-[#D8D0C3] hover:border-[#F59E0B]/70"
                    }`}
                  >
                    <Wrench className="size-3.5" />
                    Refine First
                  </button>

                  {activeState.verdict !== "pending" && (
                    <button
                      type="button"
                      onClick={() => setVerdict(activeClip.slug, "pending")}
                      title="Reset verdict to unreviewed"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#2E2A24] bg-[#121110] px-2.5 py-1.5 text-xs text-[#9E9484] hover:text-[#F4EFE6] cursor-pointer"
                    >
                      <RotateCcw className="size-3" />
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="review-clip-notes" className="text-xs font-semibold text-[#C8BFB0]">
                    Screening notes (saved locally in this browser)
                  </label>
                  <button
                    type="button"
                    onClick={() => copyText("summary", formatReviewSummaryMarkdown(catalog, triage))}
                    className="inline-flex items-center gap-1 rounded-md border border-[#353029] bg-[#1B1915] px-2 py-1 text-[11px] font-semibold text-[#D8D0C3] hover:border-[#D9A75C] cursor-pointer"
                  >
                    {copiedKey === "summary" ? <Check className="size-3 text-[#34D399]" /> : <Copy className="size-3" />}
                    {copiedKey === "summary" ? "Copied Decisions" : "Copy All Decisions"}
                  </button>
                </div>
                <textarea
                  id="review-clip-notes"
                  rows={2}
                  value={activeState.notes}
                  onChange={(e) => setNotes(activeClip.slug, e.target.value)}
                  placeholder="Note pacing tweaks, audio balance, caption fixes, or why this cut is ready to publish…"
                  className="w-full rounded-lg border border-[#322D26] bg-[#0E0D0B] px-3 py-2 text-xs text-[#F4EFE6] placeholder:text-[#6E675C] focus:border-[#D9A75C] focus:outline-none"
                />
              </div>
            </div>
          )}
        </section>

        {/* Right: Clip Switcher Rail */}
        <aside className="flex flex-col gap-3 rounded-xl border border-[#2C2822] bg-[#161412] p-3 lg:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-xs font-bold uppercase tracking-wider text-[#D9A75C]">
              Clips ({clips.length})
            </h2>
            {catalog.playlistId && (
              <button
                type="button"
                aria-pressed={playlistMode}
                onClick={() => setPlaylistMode((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                  playlistMode
                    ? "border-[#D9A75C] bg-[#2B2318] text-[#F4EFE6]"
                    : "border-[#353029] bg-[#121110] text-[#B7AEA0] hover:text-[#F4EFE6]"
                }`}
              >
                <ListVideo className="size-3" />
                {playlistMode ? "Playlist Mode" : "Play Full Playlist"}
              </button>
            )}
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter clips by review status">
            {(
              [
                ["all", `All (${clips.length})`],
                ["pending", `Pending (${counts.pending})`],
                ["publish", `Publish (${counts.publish})`],
                ["refine", `Refine (${counts.refine})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                  filter === key
                    ? "border-[#D9A75C] bg-[#282219] text-[#FAF5EB]"
                    : "border-[#2E2A24] bg-[#11100E] text-[#9E9484] hover:text-[#F4EFE6]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Clickable Clip Queue */}
          <div className="flex max-h-[68vh] flex-col gap-2 overflow-y-auto pr-0.5">
            {filteredClips.length === 0 ? (
              <p className="m-0 rounded-lg border border-dashed border-[#2E2A24] p-4 text-center text-xs text-[#8D8477]">
                No clips match this filter yet.
              </p>
            ) : (
              filteredClips.map((clip) => {
                const idx = clips.findIndex((c) => c.slug === clip.slug);
                const selected = !playlistMode && activeClip?.slug === clip.slug;
                const st = triage[clip.slug] ?? { verdict: "pending", notes: "" };
                const thumb = clip.videoId ? `https://i.ytimg.com/vi/${clip.videoId}/mqdefault.jpg` : "";

                return (
                  <button
                    key={clip.slug}
                    type="button"
                    data-testid={`review-clip-${clip.slug}`}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => selectClip(clip.slug)}
                    className={`flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? "border-[#D9A75C] bg-[#241E17]"
                        : "border-[#28241E] bg-[#121110] hover:border-[#493D2D]"
                    }`}
                  >
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded bg-black">
                      {thumb ? (
                        <img src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] font-mono text-[#7D7569]">
                          #{idx + 1}
                        </div>
                      )}
                      <span className="absolute right-1 bottom-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[10px] text-[#F4EFE6]">
                        {clip.duration}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[10px] text-[#8D8477]">
                          {String(idx + 1).padStart(2, "0")} · {clip.aspect}
                        </span>
                        <span
                          className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${verdictBadgeClass(st.verdict)}`}
                        >
                          {st.verdict === "publish" ? "Publish" : st.verdict === "refine" ? "Refine" : "Pending"}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-xs font-bold text-[#F4EFE6]">{clip.title}</div>
                      <div className="truncate text-[11px] text-[#9E9484]">
                        {st.notes.trim() ? st.notes.trim() : clip.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
