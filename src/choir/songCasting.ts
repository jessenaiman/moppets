/**
 * Declarative per-song Bible casting, riser band lineups, and directed takes (`S-5`, `D-9`).
 *
 * Every Studio 404 character uses one canonical Character Bible ID (`neon`, `cue`, `folio`, `watt`, `tracker`,
 * `tabby`, `gruff`, `chip`, `clank`, `zap`, `hertz`, `ozzi`, `deck`, `tally`, `clacker`, `click`, `fuzz`,
 * `leadsinger`, `moonbell`, `thrum`) across songs, voices, console, and stage.
 * `voiceToCast` is used strictly when an ensemble song deliberately casts a synthesis voice into a guest/band role.
 */
import type { Piece } from "./music.ts";
import { canonicalCastId, getCastCharacter, resolveDirectedTakeClip, type ActiveTakeState } from "./castManifest.ts";

export interface TimedDirectedTake {
  readonly who: string;
  readonly take: string;
  readonly startSec: number;
  readonly durationSec?: number;
}

export interface SongCastSpec {
  readonly voiceToCast?: Readonly<Record<string, string>>;
  readonly voiceDisplayOverrides?: Readonly<Record<string, { name: string; role?: string }>>;
  readonly riserBand?: readonly string[];
  readonly broadcastMic?: { readonly x: number; readonly z: number; readonly scale: number };
  readonly theaterPropMarks?: Readonly<Record<string, { readonly x: number; readonly z: number }>>;
  readonly performerMarks?: Readonly<Record<string, {
    baseX: number; baseZ: number; onRiser: boolean; topY?: number; sideTickerRig?: boolean; instrument?: "kit" | "piano" | "boxes"; heightScale?: number; modelUrl?: string;
  }>>;
  readonly timedTakes?: readonly TimedDirectedTake[];
  readonly extraRiserCast?: readonly string[];
  /** Hold unintroduced performers off-view in the wings until they walk onto their mark to sing. */
  readonly walkOnIntro?: boolean;
}

export const SPARE_PARTS_BAND: readonly string[] = ["click", "thrum", "clacker", "fuzz"];

export const CANOPY_PERCHES = {
  tally: { baseX: -0.40, baseZ: 0.40, topY: 0.40 },
  chip: { baseX: -1.98, baseZ: 0.52, topY: 0.88 },
} as const;

export const SONG_CASTING: Readonly<Record<string, SongCastSpec>> = {
  "Chip Reads the Manual": {
    riserBand: ["click"],
  },
  "Still Loading": {
    broadcastMic: { x: -0.19, z: 1.03, scale: 0.69 },
    theaterPropMarks: {
      "pad-center": { x: -0.66, z: 0.64 },
      "pad-left": { x: -2, z: 0.16 },
      "pad-right": { x: 2, z: 0.16 },
      "chime-left": { x: -3.2, z: -1.65 },
      "chime-right": { x: 3.2, z: -1.65 },
    },
  },
  "Ribbon and Felt": {
    riserBand: [],
  },
  "Rock Royalty 404": {
    riserBand: [],
  },
  "Found Things": {
    riserBand: [],
    walkOnIntro: true,
    performerMarks: {
      gruff: { baseX: -2.55, baseZ: 0.14, onRiser: false },
      tracker: { baseX: -1.18, baseZ: 0.66, onRiser: false },
      tabby: { baseX: 0.08, baseZ: 0.78, onRiser: false },
      clacker: { baseX: 1.38, baseZ: 0.68, onRiser: false },
      chip: { baseX: 2.42, baseZ: 0.54, onRiser: false },
      folio: { baseX: -1.22, baseZ: -1.18, onRiser: true },
      neon: { baseX: 1.22, baseZ: -1.18, onRiser: true },
    },
  },
  "Two Taps for a Stamp": {
    performerMarks: {
      clacker: { baseX: -1.78, baseZ: -1.55, onRiser: true, instrument: "piano" },
      click: { baseX: 1.78, baseZ: -1.55, onRiser: true, instrument: "kit" },
      chip: { baseX: -0.64, baseZ: 0.6, onRiser: false },
      tabby: { baseX: 0.73, baseZ: 0.6, onRiser: false },
    },
  },
  "Hoot, Take 404": {
    extraRiserCast: ["clank"],
    performerMarks: {
      clank: { baseX: -3.02, baseZ: -0.65, onRiser: false },
      tally: { ...CANOPY_PERCHES.tally, onRiser: false, sideTickerRig: true },
      deck: { baseX: 1.15, baseZ: 0.28, onRiser: false },
      click: { baseX: 2.55, baseZ: 0.16, onRiser: false },
    },
  },
  "Prince of Patchbays": {
    riserBand: ["click", "thrum", "clacker", "fuzz"],
  },
  "The Toaster Knows": {
    timedTakes: [{ who: "gruff", take: "toaster-shrug", startSec: 22.8, durationSec: 3.0 }],
  },
  "All Rise, Lightly Browned": {
    timedTakes: [{ who: "tabby", take: "toast", startSec: 23.5, durationSec: 6.0 }],
  },
  "One Quiet Bar": {
    riserBand: [],
  },
  "Band Night": {
    riserBand: ["click", "thrum", "clacker", "fuzz"],
  },
  "Borrowed Light": {
    riserBand: ["thrum"],
  },
  "The Neon Playbook": {
    riserBand: ["thrum", "clacker", "click"],
    extraRiserCast: ["tracker", "hertz"],
  },
  "Deep Hum & Twelve-Inch Fret": {
    riserBand: [],
  },
  "Bible · Chip": { riserBand: [] },
  "Bible · Clacker": { riserBand: [] },
  "Bible · Clank": { riserBand: [] },
  "Bible · Click": { riserBand: [] },
  "Bible · Cue": { riserBand: [] },
  "Bible · Deck": { riserBand: [] },
  "Bible · Folio": { riserBand: [] },
  "Bible · Fuzz": { riserBand: [] },
  "Bible · Gruff": { riserBand: [] },
  "Bible · Hertz": { riserBand: [] },
  "Bible · LeadSinger": { riserBand: [] },
  "Bible · Moonbell": { riserBand: [] },
  "Bible · Neon": { riserBand: [] },
  "Bible · Ozzi": { riserBand: [] },
  "Bible · Tabby": { riserBand: [] },
  "Bible · Tally": { riserBand: [] },
  "Bible · Thrum": { riserBand: [] },
  "Bible · Tracker": { riserBand: [] },
  "Bible · Watt": { riserBand: [] },
  "Bible · Zap": { riserBand: [] },
};

export function getSongCastSpec(songTitle?: string): SongCastSpec | undefined {
  return songTitle ? SONG_CASTING[songTitle] : undefined;
}

/** Resolve the Studio 404 Bible `castId` for a CHIMERA voice track ID inside `songTitle`. */
export function resolveSongCastId(voiceId: string, _studio404 = true, songTitle?: string): string {
  const spec = getSongCastSpec(songTitle);
  const override = spec?.voiceToCast?.[voiceId];
  if (override) return canonicalCastId(override);
  return canonicalCastId(voiceId);
}

/** Determine upstage riser band / extra Bible characters for `piece` (never duplicating downstage cast). */
export function resolveRiserCastIds(piece: Piece, downstageCastIds: readonly string[], _studio404 = true): string[] {
  const downSet = new Set(downstageCastIds.map(canonicalCastId));
  const spec = getSongCastSpec(piece.title);
  const requested: string[] = [];

  if (spec?.riserBand !== undefined) {
    requested.push(...spec.riserBand);
  } else if (piece.stage?.includes("band")) {
    requested.push(...SPARE_PARTS_BAND);
  }
  if (spec?.extraRiserCast?.length) {
    requested.push(...spec.extraRiserCast);
  }

  const out: string[] = [];
  for (const raw of requested) {
    const cid = canonicalCastId(raw);
    if (!downSet.has(cid) && !out.includes(cid) && getCastCharacter(cid)) {
      out.push(cid);
    }
  }
  return out;
}

/**
 * Determine whether performer (`voiceId`, `castId`) has an active directed take clip at `(beat, timeSec)`.
 */
export function resolveActiveDirectedTake(
  piece: Piece,
  voiceId: string,
  castId: string,
  beat: number,
  timeSec: number,
  beatSec: number,
  leadInSec: number,
): ActiveTakeState | null {
  const canon = canonicalCastId(castId);

  for (const tk of piece.takes ?? []) {
    if (tk.who !== voiceId && canonicalCastId(tk.who) !== canon) continue;
    const clip = resolveDirectedTakeClip(canon, tk.take);
    if (!clip) continue;
    const clipDur = clip.frames / Math.max(1, clip.fps);
    const startSec = leadInSec + tk.beat * beatSec;
    const elapsed = timeSec - startSec;
    if (elapsed >= 0 && elapsed < clipDur) {
      return { clipKey: clip.clipKey, elapsedSec: elapsed, durationSec: clipDur };
    }
  }

  const spec = getSongCastSpec(piece.title);
  for (const tk of spec?.timedTakes ?? []) {
    if (tk.who !== voiceId && canonicalCastId(tk.who) !== canon) continue;
    const clip = resolveDirectedTakeClip(canon, tk.take);
    if (!clip) continue;
    const clipDur = tk.durationSec ?? clip.frames / Math.max(1, clip.fps);
    const elapsed = timeSec - tk.startSec;
    if (elapsed >= 0 && elapsed < clipDur) {
      return { clipKey: clip.clipKey, elapsedSec: elapsed, durationSec: clipDur };
    }
  }

  for (const cue of piece.cues ?? []) {
    if (cue.who !== voiceId && canonicalCastId(cue.who) !== canon) continue;
    const clip = resolveDirectedTakeClip(canon, cue.gesture);
    if (!clip) continue;
    if (cue.gesture === "bow" && beat < piece.beats - 12 && piece.kind !== "skit") continue;
    const clipDur = clip.frames / Math.max(1, clip.fps);
    const startSec = leadInSec + cue.beat * beatSec;
    const elapsed = timeSec - startSec;
    if (elapsed >= 0 && elapsed < clipDur) {
      return { clipKey: clip.clipKey, elapsedSec: elapsed, durationSec: clipDur };
    }
  }

  return null;
}

export function resolveMultiplaneGagActive(
  piece: Piece,
  voiceId: string,
  castId: string,
  beat: number,
  timeSec: number,
  beatSec: number,
  leadInSec: number,
): boolean {
  const canon = canonicalCastId(castId);
  for (const tk of piece.takes ?? []) {
    if (tk.who !== voiceId && canonicalCastId(tk.who) !== canon) continue;
    if (
      tk.take === "adjust-specs" ||
      tk.take === "probe-arc" ||
      tk.take === "overdrive" ||
      tk.take === "overdrive-arc" ||
      tk.take === "shred" ||
      tk.take === "ticker-cue" ||
      tk.take === "crt-answer" ||
      tk.take === "tilt" ||
      tk.take === "gasp" ||
      tk.take === "listening" ||
      tk.take === "listen"
    ) {
      const startSec = leadInSec + tk.beat * beatSec;
      const dur = Math.max(2.6, (tk.beats ?? 4) * beatSec);
      if (timeSec >= startSec && timeSec < startSec + dur) return true;
    }
  }
  return false;
}
