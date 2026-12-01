import type { PerformerAvatarCel } from "../choir/performer";
import type { Track } from "../choir/music";

/** Score-relative stage business for Hoot. Sampling the same beat after a seek
 * gives the slate, the birds and the lookout the same pose. */
export function canopyPerformance(section: string, elapsedBeats: number, tally?: Track, scoreBeat = 0) {
  const beat = Math.max(0, elapsedBeats);
  const chorus = section === "chorus";
  const recount = section === "recount bridge";
  const ending = section === "curtain call" || section === "Finale";
  const countingIn = recount && beat >= 18;
  const take = recount ? (beat < 1 ? 404 : countingIn ? 403 : 402) : chorus || ending ? 404 : 403;
  const sinceChange = recount ? beat - (countingIn ? 18 : 1) : chorus ? beat : Infinity;
  // Lift the clapstick and let it fall faster than it rose.
  const lift = Math.max(0, Math.min(1, sinceChange / 0.65));
  const drop = Math.min(1, Math.max(0, (sinceChange - 0.65) / 0.3));
  const clapstick = lift * (2 - lift) * (1 - drop * drop);
  const hoo = tally?.events.find(note => note.line !== undefined && tally.phrases?.[note.line] === "Hoo!"
    && note.beat <= scoreBeat && scoreBeat < note.beat + note.beats);
  const duetLook = hoo ? Math.min(1, (scoreBeat - hoo.beat) / 0.5, (hoo.beat + hoo.beats - scoreBeat) / 0.45) : 0;
  const reaction = recount && ((beat >= 1 && beat < 4) || (beat >= 8 && beat < 10)) ? "tilt"
    : (chorus || countingIn) && sinceChange >= 0 && sinceChange < 2 ? "nod"
    : ending && beat < 3 ? "bow" : null;
  return { take, clapstick, duetLook, reaction, reactionBeat: Number.isFinite(sinceChange) ? sinceChange : beat };
}

/** The wide Flow take contains 95 photographed frames, including the complete wing extension and bow. */
export const tallyPerformanceSheets = Array.from({ length: 6 }, (_, i) => `/cast/sets/canopy/tally/performance-${i}.webp`);

export function tallyPerformanceCel(section: string, sectionBeat: number, secondsPerBeat: number): PerformerAvatarCel | undefined {
  // Play the complete take on the chorus. On the curtain call, start the bow
  // at the written "bow" and hold the settled final pose through the release.
  const elapsed = Math.max(0, sectionBeat) * secondsPerBeat;
  let frame;
  if (section === "chorus" && elapsed < 95 / 12) frame = Math.floor(elapsed * 12);
  else if (section === "curtain call" && sectionBeat >= 5) frame = Math.min(94, 58 + Math.floor((sectionBeat - 5) * secondsPerBeat * 12));
  else if (section === "Finale") frame = Math.min(94, 77 + Math.floor(elapsed * 12));
  else return undefined;
  return { atlasUrl: tallyPerformanceSheets[Math.floor(frame / 16)], cols: 4, rows: 4,
    frame: frame % 16, action: "canopy-performance", source: "fmv-manifest" };
}
