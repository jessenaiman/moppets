import type { StageBackgroundId } from "./stageBackgrounds.ts";

interface SongBackdropHint {
  readonly title: string;
  readonly kind?: string;
  readonly description?: string;
}

const BACKDROP_RULES: readonly (readonly [StageBackgroundId, RegExp])[] = [
  ["cardboard-horse", /cardboard horse/i],
  ["found-attic", /found things/i],
  [
    "starlight",
    /starlight|lullaby|midnight|moon|hush now|sleep|night|shadows keep|static lullaby|borrowed light|quiet bar|crumb heist/i,
  ],
  [
    "rain",
    /\brain\b|\bfog\b|\bblues\b|ripple|pond|puddles|late answer|left in the workshop|still loading/i,
  ],
  [
    "crt-wall",
    /autocomplete|socket|manual|codebase|patchbay|tracking lines|every button|logger|channel 404|room tone|roll call|ask me anything|rewind|rerun|\bline\?|broadcast|four-oh-four|toaster|\btoast\b|all rise/i,
  ],
  [
    "aurora",
    /overdrive|pip repeats|neon playbook|two tubes|shelf canon|ribbon and felt|five beats fast|five-beat alibi|hoot, take 404|feathers and chrome|twelve-inch fret/i,
  ],
  [
    "sunset",
    /\bfarm\b|winter|barn|meadow|porch|fiddle|two-step|morning bell|backpack parade|steps to the sun|stitched out loud|hoedown|pasture|jam in my top hat|found a key|stamp/i,
  ],
];

/**
 * Deterministically pick the best Studio 404 stage backdrop for a song without modifying `.song` syntax.
 */
export function resolveSongBackdrop(song: SongBackdropHint): StageBackgroundId {
  const haystack = `${song.title} ${song.description ?? ""}`.trim();
  for (const [id, pattern] of BACKDROP_RULES) {
    if (pattern.test(song.title)) return id;
  }
  if (song.kind === "skit") return "crt-wall";
  for (const [id, pattern] of BACKDROP_RULES) {
    if (pattern.test(haystack)) return id;
  }
  return "velvet";
}
