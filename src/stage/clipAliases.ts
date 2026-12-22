const DIRECTIVE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "crt-answer": ["sing-visemes", "Speech shapes", "nod", "sing", "point-and-pinch", "show"],
  "confused-double-take": ["Confused double take", "Double take", "gasp", "shrug", "tilt", "Doubtful", "spark-surge"],
  "excited-discovery": ["Excited discovery", "cheer", "Delighted", "jump", "spark-surge", "laugh"],
  "proud-introduction": ["Proud introduction", "bow", "wave", "sing", "Arms out"],
  "ticker-cue": ["conduct", "clap", "count-in", "nod", "dance", "sing"],
  "playing-drums": ["drums", "clap", "count-in", "conduct", "dance"],
  "playing-the-violin": ["violin", "dance", "sing", "croon"],
  "guitar-playing": ["guitar", "headbang", "dance", "strut"],
  "shred": ["guitar", "headbang", "spark-surge", "dance"],
  "happy-idle": ["happy-idle", "cheer", "Delighted", "Paw wave", "wave", "laugh", "idle", "Stand"],
  "alt-idle": ["happy-idle", "Listen", "idle", "Stand"],
  "sitting-idle": ["sit", "Listen", "idle", "Stand"],
  "sleeping-idle": ["yawn", "sit", "Listen", "idle"],
  "quick-formal-bow": ["Curtain bow", "bow", "Proud introduction", "wave"],
  "spin-in-place": ["spin", "dance", "Tail swish", "spark-surge"],
  "crouch-to-stand": ["jump", "dance", "nod", "Stand", "idle"],
  "jump-down": ["jump", "spark-surge", "Excited discovery", "dance"],
  "walk-right": ["Walk in place", "walk-cycle", "Stage walk", "walk", "strut"],
  "arms-out": ["Arms out", "Proud introduction", "wave"],
  "arms out": ["Arms out", "Proud introduction", "wave"],
  "drawer-lead": ["sing", "croon", "Speech shapes", "Proud introduction", "wave"],
  "acting-sheet": ["sing", "Speech shapes", "nod", "point-and-pinch", "show"],
  "adjust-specs": ["tilt", "nod", "Ear flick", "Listen", "idle"],
  "toaster-shrug": ["shrug", "Doubtful", "Confused double take", "tilt"],
  "cuff-reach": ["Cuff reach", "Arms out", "wave", "reach", "point-and-pinch"],
  "ear-flick": ["Ear flick", "tilt", "Double take"],
  "paw-wave": ["Paw wave", "wave", "Arms out", "Proud introduction"],
  "wave-goodbye": ["Paw wave", "wave", "Curtain bow", "bow"],
  "probe-arc": ["conduct", "point-and-pinch", "show", "Arms out", "tilt"],
  "tape-jam": ["dance", "headbang", "strut", "drums", "guitar"],
  "logging-clip": ["nod", "point-and-pinch", "Listen", "idle"],
  "audition-beats": ["clap", "count-in", "dance", "sing"],
  "biascheck-skit": ["shrug", "tilt", "Double take", "Speech shapes"],
  "performance": ["sing", "croon", "dance", "Arms out", "Proud introduction"],
  "belt": ["sing", "cheer", "Arms out", "Excited discovery"],
  "chuckle": ["laugh", "Delighted", "cheer", "nod"],
  clapping: ["clap", "count-in", "cheer", "dance"],
  cheering: ["cheer", "Delighted", "Excited discovery", "jump"],
  dancing: ["dance", "Delighted", "strut", "Excited discovery", "headbang"],
  waving: ["Paw wave", "wave", "Arms out", "Proud introduction"],
  running: ["run", "Walk in place", "walk-cycle", "Stage walk", "walk", "strut"],
  turning: ["spin", "dance", "Tail swish", "strut"],
  turn: ["spin", "dance", "Tail swish", "strut"],
  laugh: ["laugh", "Delighted", "Excited discovery", "cheer", "spark-surge"],
  bow: ["Curtain bow", "bow", "Proud introduction", "wave"],
  gasp: ["Double take", "gasp", "Confused double take", "panic", "spark-surge"],
  shrug: ["shrug", "Doubtful", "Confused double take", "tilt"],
  nod: ["nod", "Stand", "Listen", "Watching the lights"],
  tilt: ["tilt", "Ear flick", "Double take", "Confused double take"],
  cheer: ["cheer", "Delighted", "Excited discovery", "jump", "spark-surge"],
  wave: ["Paw wave", "wave", "Arms out", "Proud introduction"],
  clap: ["clap", "count-in", "cheer", "dance"],
  jump: ["jump", "spark-surge", "Excited discovery", "dance"],
  dance: ["dance", "Delighted", "strut", "Excited discovery", "headbang"],
  spin: ["spin", "dance", "Tail swish", "spark-surge"],
  walk: ["Walk in place", "walk-cycle", "Stage walk", "walk", "strut"],
  sing: ["sing", "croon", "Speech shapes", "sing-visemes", "Arms out", "Proud introduction"],
  celebrate: ["cheer", "Delighted", "Excited discovery", "dance", "jump"],
  listen: ["Listen", "nod", "Watching the lights", "Stand", "idle"],
  yawn: ["yawn", "sit", "Listen", "idle"],
  toast: ["cheer", "wave", "Arms out", "laugh"],
  stamp: ["nod", "clap", "count-in", "point-and-pinch"],
  letter: ["show", "point-and-pinch", "Arms out", "sing"],
  reach: ["Cuff reach", "Arms out", "point-and-pinch", "wave"],
  cast: ["Arms out", "Proud introduction", "wave", "sing"],
  react: ["Double take", "tilt", "nod", "shrug"],
  action: ["dance", "strut", "cheer", "sing"],
  idle: ["idle", "happy-idle", "Stand", "Listen"],
};

const ALIAS_KEYS = Object.keys(DIRECTIVE_ALIASES).sort((a, b) => b.length - a.length);

function pickClip(names: readonly string[], prefs: readonly string[]): string | null {
  for (const pref of prefs) {
    const exact = names.find((n) => n === pref);
    if (exact) return exact;
    const lower = pref.toLowerCase();
    const ci = names.find((n) => n.toLowerCase() === lower || n.toLowerCase().includes(lower));
    if (ci) return ci;
  }
  return null;
}

export function resolveAutoClip(
  names: readonly string[],
  singing: boolean,
  sec: string,
  directive?: string,
  moving = false,
): string | null {
  if (!names.length) return null;
  if (names.length === 1) return names[0]!;
  if (directive) {
    const key = directive.toLowerCase();
    const exactHit = names.find((n) => n.toLowerCase() === key);
    if (exactHit) return exactHit;
    for (const k of ALIAS_KEYS) {
      if (key.includes(k)) {
        const hit = pickClip(names, DIRECTIVE_ALIASES[k]!);
        if (hit) return hit;
      }
    }
    const subHit = pickClip(names, [key]);
    if (subHit) return subHit;
  }
  if (moving) {
    const walkHit = pickClip(names, ["Walk in place", "walk-cycle", "Stage walk", "walk", "run", "strut"]);
    if (walkHit) return walkHit;
  }
  if (sec.includes("horn") || sec.includes("break") || sec.includes("bridge")) {
    const hit = pickClip(names, ["Double take", "gasp", "Confused double take", "spark-surge", "Excited discovery", "shrug"]);
    if (hit) return hit;
  }
  if (sec.includes("curtain") || sec.includes("finale") || sec.includes("bow") || sec.includes("outro")) {
    const hit = pickClip(names, ["Curtain bow", "bow", "Proud introduction", "wave", "clap"]);
    if (hit) return hit;
  }
  if (sec.includes("trot") || sec.includes("chorus") || sec.includes("reprise")) {
    const hit = pickClip(names, singing
      ? ["dance", "Delighted", "Paw wave", "cheer", "Excited discovery", "sing-visemes", "Speech shapes", "sing"]
      : ["Tail swish", "wave", "dance", "Delighted", "point-and-pinch", "Watching the lights", "idle"]);
    if (hit) return hit;
  }
  if (sec.includes("saddle") || sec.includes("intro")) {
    const hit = pickClip(names, singing
      ? ["Arms out", "count-in", "sing-visemes", "Speech shapes", "Proud introduction", "sing"]
      : ["Listen", "Arms out", "count-in", "Watching the lights", "Stand", "idle"]);
    if (hit) return hit;
  }
  return singing
    ? pickClip(names, ["sing", "croon", "Speech shapes", "sing-visemes", "Arms out", "Proud introduction", "Washtub bass", "conduct", "show"]) ?? names[0]!
    : pickClip(names, ["idle", "happy-idle", "Stand", "Listen", "Watching the lights", "Washtub bass", "nod", "tilt", "croon"]) ?? names[0]!;
}
