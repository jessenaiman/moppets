import type { StageBackgroundId } from "./stageBackgrounds.ts";

interface SongBackdropHint {
  readonly title: string;
  readonly kind?: string;
  readonly description?: string;
  readonly world?: string;
}

const WORLD_BACKDROPS: Readonly<Record<string, StageBackgroundId>> = {
  "duck-pond-bridge": "duck-pond",
  "baking-cottage": "baking-cottage",
  "oak-cow-pasture": "oak-pasture",
  "hilltop-bell-pavilion": "bell-pavilion",
  "horse-stable-corral": "horse-corral",
  "school-playground": "farm-school",
  "farmhouse-porch": "farmhouse-porch",
  "pig-pen-yard": "pig-pen",
  "frosty-fields": "frosty-fields",
  "winter-farm": "winter-barn",
  "studio-404": "crt-wall",
};

const BACKDROP_RULES: readonly (readonly [StageBackgroundId, RegExp])[] = [
  ["cardboard-horse", /cardboard horse/i],
  ["found-attic", /found things/i],
  ["duck-pond", /minnow|duck pond|winter pond|pond judges/i],
  ["pig-pen", /pig pen|mud yard/i],
  ["farm-school", /recess bell|farm school|school playground/i],
  ["baking-cottage", /patchwork storybook|rafter three|whiskers.*tango|toaster|greenroom toast|all rise|letter|rerun/i],
  ["club-workshop", /left in the workshop|every socket|band night|overdrive 404|rock royalty|twelve-inch fret|clank.*fuzz|ozzi|broadcast 404/i],
  [
    "winter-barn",
    /cow pasture|barn hoedown|winter fiddle|winter ska|recess bell|winter bell|winter funk|winter porch|winter skiffle|pocket watch|toasty.*feathers/i,
  ],
  [
    "starlight",
    /starlight|lullaby|midnight|moon|hush now|sleep|night|shadows keep|static lullaby|borrowed light|quiet bar|crumb heist|take two/i,
  ],
  [
    "rain",
    /\brain\b|\bfog\b|\bblues\b|ripple|puddles|late answer|still loading|mainframe/i,
  ],
  [
    "crt-wall",
    /autocomplete|manual|codebase|patchbay|tracking lines|every button|logger|channel 404|room tone|roll call|ask me anything|rewind|\bline\?|broadcast|four-oh-four/i,
  ],
  [
    "aurora",
    /pip repeats|neon playbook|two tubes|shelf canon|ribbon and felt|five beats fast|five-beat alibi|hoot, take 404|feathers and chrome|tally/i,
  ],
  [
    "sunset",
    /\bfarm\b|winter|barn|meadow|porch|fiddle|two-step|morning bell|backpack parade|steps to the sun|stitched out loud|hoedown|pasture|jam in my top hat|found a key|stamp/i,
  ],
];

/**
 * Deterministically pick the best Studio 404 stage backdrop using explicit `world:` headers and title/about rules.
 */
export function resolveSongBackdrop(song: SongBackdropHint): StageBackgroundId {
  if (/cardboard horse/i.test(song.title)) return "cardboard-horse";
  if (/found things/i.test(song.title)) return "found-attic";
  if (/broadcast 404/i.test(song.title)) return "club-workshop";
  if (/toaster|greenroom toast|all rise|letter|rerun/i.test(song.title)) return "baking-cottage";
  const worldKey = song.world?.trim().toLowerCase();
  if (worldKey && worldKey in WORLD_BACKDROPS) {
    return WORLD_BACKDROPS[worldKey]!;
  }
  for (const [id, pattern] of BACKDROP_RULES) {
    if (pattern.test(song.title)) return id;
  }
  if (song.kind === "skit") return "crt-wall";
  const haystack = `${song.title} ${song.description ?? ""}`.trim();
  for (const [id, pattern] of BACKDROP_RULES) {
    if (pattern.test(haystack)) return id;
  }
  return "velvet";
}
