import { describe, expect, it } from "bun:test";
import {
  formatReviewSummaryMarkdown,
  playlistUrlFor,
  REVIEW_CATALOG,
  youtubeEmbedUrlFor,
  youtubePlaylistEmbedUrlFor,
  youtubeWatchUrlFor,
} from "../src/reader/reviewCatalog.ts";

describe("reviewCatalog", () => {
  it("lists all 7 Studio 404 review clips with metadata", () => {
    expect(REVIEW_CATALOG.clips.length).toBe(7);
    for (const clip of REVIEW_CATALOG.clips) {
      expect(clip.slug.length).toBeGreaterThan(0);
      expect(clip.title.length).toBeGreaterThan(0);
      expect(clip.duration.length).toBeGreaterThan(0);
    }
  });

  it("builds YouTube watch, embed, and playlist URLs safely", () => {
    expect(playlistUrlFor("PL123")).toBe("https://www.youtube.com/playlist?list=PL123");
    expect(playlistUrlFor("")).toBe("");
    expect(youtubeWatchUrlFor("abc12345678", "PL123")).toBe(
      "https://www.youtube.com/watch?v=abc12345678&list=PL123",
    );
    expect(youtubeEmbedUrlFor("abc12345678", "PL123")).toContain(
      "https://www.youtube.com/embed/abc12345678?",
    );
    expect(youtubeEmbedUrlFor("abc12345678", "PL123")).toContain("list=PL123");
    expect(youtubePlaylistEmbedUrlFor("PL123")).toContain(
      "https://www.youtube.com/embed/videoseries?list=PL123",
    );
  });

  it("formats Publish vs Refine triage summary markdown", () => {
    const md = formatReviewSummaryMarkdown(
      {
        ...REVIEW_CATALOG,
        playlistId: "PLtest",
      },
      {
        "tally-and-splice": { verdict: "publish", notes: "Clean 24fps seams" },
        "ten-design-skills": { verdict: "refine", notes: "Inset title margin" },
      },
    );
    expect(md).toContain("https://www.youtube.com/playlist?list=PLtest");
    expect(md).toContain("[PUBLISH] **Studio 404: Tally & Splice");
    expect(md).toContain("Notes: Clean 24fps seams");
    expect(md).toContain("[REFINE FIRST] **Remi & Hype: 10 Design Skills**");
    expect(md).toContain("Notes: Inset title margin");
  });
});
