/**
 * Pure zero-dependency YouTube `.srt` subtitle generator built directly from
 * `MoppetVideoProps` word-timed speech/lyric clips (`videoProject.ts`).
 *
 * Supports optional `introOffsetSec` so exported `.srt` files drop straight into
 * YouTube Studio with millisecond-exact sync when recorded with an Intro Title Card.
 */
import type { MoppetVideoProps, VideoBubbleWord } from "../choir/videoProject.ts";

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const pad3 = (n: number) => String(n).padStart(3, "0");
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`;
}

interface SrtCue {
  readonly startSec: number;
  readonly endSec: number;
  readonly speaker: string;
  readonly text: string;
}

function splitWordPhrases(words: readonly VideoBubbleWord[], maxChars = 48): VideoBubbleWord[][] {
  if (!words.length) return [];
  const chunks: VideoBubbleWord[][] = [];
  let start = 0;
  let length = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const next = words[i + 1];
    length += w.text.length + 1;
    if (!next || length + next.text.length > maxChars || (length >= 24 && /[,;:.!?]$/.test(w.text))) {
      chunks.push(words.slice(start, i + 1));
      start = i + 1;
      length = 0;
    }
  }
  return chunks;
}

export function buildSrtFromProject(
  project: Pick<MoppetVideoProps, "bubbles">,
  options?: { readonly introOffsetSec?: number; readonly includeSpeaker?: boolean },
): string {
  const offset = Math.max(0, options?.introOffsetSec ?? 0);
  const includeSpeaker = options?.includeSpeaker ?? true;
  const cues: SrtCue[] = [];

  for (const b of project.bubbles) {
    const bubbleEnd = b.startSec + Math.max(0.6, b.durationSec);
    const words = b.words ?? [];
    if (words.length > 0 && b.text.length > 50) {
      const chunks = splitWordPhrases(words, 48);
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        const startSec = chunk[0]!.startSec + offset;
        const nextChunkStart = chunks[i + 1]?.[0]?.startSec;
        const rawEnd = chunk[chunk.length - 1]!.endSec;
        const endSec =
          Math.max(
            startSec + 0.35,
            nextChunkStart !== undefined ? Math.min(nextChunkStart - 0.04, rawEnd + 0.25) : Math.max(rawEnd, bubbleEnd),
          ) + offset;
        cues.push({
          startSec,
          endSec: Math.max(startSec + 0.35, endSec),
          speaker: b.speaker,
          text: chunk.map((w) => w.text).join(" ").trim(),
        });
      }
    } else {
      cues.push({
        startSec: b.startSec + offset,
        endSec: bubbleEnd + offset,
        speaker: b.speaker,
        text: b.text.trim(),
      });
    }
  }

  cues.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);

  return cues
    .map((cue, idx) => {
      const prefix = includeSpeaker && cue.speaker ? `[${cue.speaker}] ` : "";
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${prefix}${cue.text}\n`;
    })
    .join("\n");
}

export function downloadSrt(
  project: Pick<MoppetVideoProps, "slug" | "bubbles">,
  options?: { readonly introOffsetSec?: number; readonly includeSpeaker?: boolean },
): boolean {
  const content = buildSrtFromProject(project, options);
  if (!content.trim()) return false;
  const blob = new Blob([content], { type: "application/x-subrip;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${project.slug || "moppets"}.srt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
