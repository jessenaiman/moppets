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
import songStagingData from "./songStaging.json" with { type: "json" };

export interface TimedDirectedTake {
  readonly who: string;
  readonly take: string;
  readonly startSec: number;
  readonly durationSec?: number;
}

export interface SongCastSpec {
  readonly worldId?: string;
  readonly voiceToCast?: Readonly<Record<string, string>>;
  readonly voiceDisplayOverrides?: Readonly<Record<string, { name: string; role?: string }>>;
  readonly riserBand?: readonly string[];
  readonly broadcastMic?: { readonly x: number; readonly z: number; readonly scale: number };
  readonly pullTabStopX?: number;
  readonly theaterPropMarks?: Readonly<Record<string, { readonly x: number; readonly z: number }>>;
  readonly performerMarks?: Readonly<Record<string, {
    baseX: number; baseZ: number; onRiser: boolean; rotY?: number; foldLayer?: number; topY?: number; sideTickerRig?: boolean; instrument?: "kit" | "piano" | "boxes"; heightScale?: number;
  }>>;
  readonly timedTakes?: readonly TimedDirectedTake[];
  readonly extraRiserCast?: readonly string[];
  /** Hold unintroduced performers off-view in the wings until they walk onto their mark to sing. */
  readonly walkOnIntro?: boolean;
}

export const SPARE_PARTS_BAND: readonly string[] = ["click", "thrum", "clacker", "fuzz"];
export const MAX_NON_ENSEMBLE_CAST = 5;

export interface EnsembleSongLike {
  readonly id?: string;
  readonly title?: string;
  readonly tab?: string;
  readonly ensemble?: boolean;
  readonly stage?: readonly string[];
}

const ENSEMBLE_IDS = new Set(["intro", "the-first-hello"]);
const ENSEMBLE_TITLES = new Set(["The First Hello"]);

/** Returns true only for explicitly labeled Ensemble songs (like `intro` / *The First Hello*). */
export function isEnsembleSong(songOrId?: string | EnsembleSongLike | null): boolean {
  if (!songOrId) return false;
  if (typeof songOrId === "string") {
    const clean = songOrId.trim();
    return ENSEMBLE_IDS.has(clean.toLowerCase()) || ENSEMBLE_TITLES.has(clean) || /\bensemble\b/i.test(clean);
  }
  if (songOrId.ensemble === true) return true;
  if (songOrId.id && ENSEMBLE_IDS.has(songOrId.id.toLowerCase())) return true;
  if (songOrId.title && (ENSEMBLE_TITLES.has(songOrId.title) || /\bensemble\b/i.test(songOrId.title))) {
    return true;
  }
  if (songOrId.tab && /\bensemble\b/i.test(songOrId.tab)) return true;
  return false;
}

/** Cap active on-stage performers at `MAX_NON_ENSEMBLE_CAST` (5) for non-Ensemble songs. */
export function capNonEnsembleCast<T extends string>(
  castIds: readonly T[],
  songOrId?: string | EnsembleSongLike | null,
  leadCastId?: string,
): T[] {
  const unique: T[] = [];
  for (const id of castIds) {
    if (!unique.includes(id)) unique.push(id);
  }
  if (isEnsembleSong(songOrId) || unique.length <= MAX_NON_ENSEMBLE_CAST) {
    return unique;
  }
  if (leadCastId) {
    const idx = unique.indexOf(leadCastId as T);
    if (idx > 0) {
      unique.splice(idx, 1);
      unique.unshift(leadCastId as T);
    }
  }
  return unique.slice(0, MAX_NON_ENSEMBLE_CAST);
}

export const CANOPY_PERCHES = {
  tally: { baseX: -0.40, baseZ: 0.40, topY: 0.40 },
  chip: { baseX: -1.98, baseZ: 0.52, topY: 0.88 },
} as const;

export const SONG_CASTING: Readonly<Record<string, SongCastSpec>> = songStagingData as Readonly<Record<string, SongCastSpec>>;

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
export function resolveRiserCastIds(
  piece: Piece,
  downstageCastIds: readonly string[],
  _studio404 = true,
): string[] {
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

  const ensemble = isEnsembleSong(piece);
  const maxRiserSlots = ensemble ? Infinity : Math.max(0, MAX_NON_ENSEMBLE_CAST - downSet.size);
  const out: string[] = [];
  for (const raw of requested) {
    if (out.length >= maxRiserSlots) break;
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
    const ch = getCastCharacter(canon);
    if (!clip && !ch?.model3d) continue;
    const clipDur = clip ? clip.frames / Math.max(1, clip.fps) : Math.max(1.8, (tk.beats ?? 4) * beatSec);
    const startSec = leadInSec + tk.beat * beatSec;
    const elapsed = timeSec - startSec;
    if (elapsed >= 0 && elapsed < clipDur) {
      return { clipKey: clip ? clip.clipKey : tk.take, elapsedSec: elapsed, durationSec: clipDur };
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
