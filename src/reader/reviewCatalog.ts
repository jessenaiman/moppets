/**
 * Unlisted YouTube screening playlist + per-clip Publish/Refine review triage persistence.
 */
import reviewData from "../../songs/youtube-review.json";

export interface ReviewClipEntry {
  slug: string;
  title: string;
  subtitle: string;
  duration: string;
  aspect: string;
  resolution: string;
  videoId: string;
  sourcePath: string;
}

export interface ReviewPlaylistCatalog {
  playlistTitle: string;
  playlistId: string;
  channelUrl: string;
  clips: ReviewClipEntry[];
}

export type ReviewVerdict = "pending" | "publish" | "refine";

export interface ClipTriageState {
  verdict: ReviewVerdict;
  notes: string;
  updatedAt?: string;
}

const STORAGE_KEY = "studio404-review-triage-v1";

export const REVIEW_CATALOG: ReviewPlaylistCatalog = reviewData as ReviewPlaylistCatalog;

export function playlistUrlFor(playlistId: string): string {
  return playlistId ? `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}` : "";
}

export function youtubeWatchUrlFor(videoId: string, playlistId?: string): string {
  if (!videoId) return "";
  const base = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  return playlistId ? `${base}&list=${encodeURIComponent(playlistId)}` : base;
}

export function youtubeEmbedUrlFor(videoId: string, playlistId?: string): string {
  if (!videoId) return "";
  const params = new URLSearchParams({
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
  });
  if (playlistId) params.set("list", playlistId);
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function youtubePlaylistEmbedUrlFor(playlistId: string): string {
  if (!playlistId) return "";
  const params = new URLSearchParams({
    list: playlistId,
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
  });
  return `https://www.youtube.com/embed/videoseries?${params.toString()}`;
}

export function loadReviewTriage(): Record<string, ClipTriageState> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<
      string,
      Partial<ClipTriageState>
    >;
    const out: Record<string, ClipTriageState> = {};
    for (const [slug, item] of Object.entries(raw)) {
      if (!item || typeof item !== "object") continue;
      const verdict: ReviewVerdict =
        item.verdict === "publish" || item.verdict === "refine" ? item.verdict : "pending";
      out[slug] = {
        verdict,
        notes: typeof item.notes === "string" ? item.notes : "",
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : undefined,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveReviewTriage(next: Record<string, ClipTriageState>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors in private browsing
  }
}

export function formatReviewSummaryMarkdown(
  catalog: ReviewPlaylistCatalog,
  triage: Record<string, ClipTriageState>,
): string {
  const lines: string[] = [
    `# ${catalog.playlistTitle}`,
    catalog.playlistId ? `Playlist: ${playlistUrlFor(catalog.playlistId)}` : "",
    "",
  ];
  for (const [idx, clip] of catalog.clips.entries()) {
    const state = triage[clip.slug] ?? { verdict: "pending", notes: "" };
    const badge =
      state.verdict === "publish"
        ? "[PUBLISH]"
        : state.verdict === "refine"
          ? "[REFINE FIRST]"
          : "[UNREVIEWED]";
    const link = clip.videoId ? `https://youtu.be/${clip.videoId}` : "(unlinked)";
    lines.push(`${idx + 1}. ${badge} **${clip.title}** (${clip.duration}) — ${link}`);
    if (state.notes.trim()) {
      lines.push(`   - Notes: ${state.notes.trim()}`);
    }
  }
  return lines.filter((line, i, arr) => line !== "" || arr[i - 1] !== "").join("\n");
}
