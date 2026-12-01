/**
 * The pronouncing dictionaries (CHIMERA's English CMUdict and Mandarin Pinyin lexicons):
 * one per page, read by every lyric and speech call.
 */
import { EnglishG2P, hasHan, MandarinLexicon } from "@chimera/wasm/engine.ts";

export { hasHan };
export const g2p = new EnglishG2P();
export const mandarin = new MandarinLexicon();

export async function ensureLyricsLexicons(piece?: {
  tracks: readonly { phrases?: readonly string[]; lines?: readonly string[]; events: readonly { text: string }[] }[];
}): Promise<void> {
  const tasks: Promise<void>[] = [g2p.load()];
  if (
    piece &&
    piece.tracks.some(
      (t) =>
        t.phrases?.some(hasHan) ||
        t.lines?.some(hasHan) ||
        t.events.some((e) => hasHan(e.text)),
    )
  ) {
    tasks.push(mandarin.load());
  }
  await Promise.all(tasks);
}
